import { matchesKeyboardShortcut } from '~/common/shortcut';
import { watchReactComponents } from '~/composables/UseReactHook';
import {
  createObjectId,
  getActivePlayerVideo,
  getPlayerHost,
  getPlayerVideo,
  hasMethods,
} from '~/composables/usePlayerHost';
import { mountControl } from '~/modules/mountComponent';
import AudioCompressorButton from '~/modules/video/audio-compressor/components/AudioCompressorButton';
import { readCompressorConfig, subscribeCompressorConfig } from '~/modules/video/audio-compressor/compressorConfig';
import { createCompressorSession } from '~/modules/video/audio-compressor/compressorSession';
import type { CompressorSession } from '~/modules/video/audio-compressor/compressorSession';
import type { CompressorNativePlayer } from '~/modules/video/audio-compressor/compressorVolume';
import '~/assets/Scss/modules/audio-compressor.scss';

const nativePlayerMethods = ['getHTMLVideoElement', 'getVolume', 'setVolume', 'setMuted'] as const;

interface BoundVideoEntry {
  session: CompressorSession;
  owners: number;
}

export function startAudioCompressor(pageDocument: Document = document): () => void {
  let config = readCompressorConfig();
  const sessions = new WeakMap<HTMLVideoElement, CompressorSession>();
  const bound = new Map<HTMLVideoElement, BoundVideoEntry>();

  const getSession = (video: HTMLVideoElement): CompressorSession => {
    let session = sessions.get(video);
    if (!session) {
      session = createCompressorSession(video, config);
      sessions.set(video, session);
    }
    return session;
  };

  const stopConfig = subscribeCompressorConfig((nextConfig) => {
    config = nextConfig;
    bound.forEach(({ session }) => session.updateConfig(config));
  });

  const identify = createObjectId();
  const stopPlayers = watchReactComponents<
    { videoPlayer?: unknown },
    { native: CompressorNativePlayer; video: HTMLVideoElement; host: HTMLElement }
  >({
    document: pageDocument,
    identify: (fiber) => {
      const native = fiber.memoizedProps?.videoPlayer;
      if (!hasMethods<CompressorNativePlayer>(native, nativePlayerMethods)) return null;
      const video = native.getHTMLVideoElement();
      if (!(video instanceof HTMLVideoElement) || !video.isConnected || video.id !== 'video-player') return null;
      const host = getPlayerHost(video);
      if (!host) return null;
      return {
        key: `${identify(native)}:${identify(video)}:${identify(host)}`,
        data: { native, video, host },
      };
    },
    hook: (_fiber, { native, video, host }) => {
      const existing = bound.get(video);
      if (existing) {
        existing.owners += 1;
      } else {
        const session = getSession(video);
        session.updateConfig(config);
        session.bind(native, host);
        bound.set(video, { session, owners: 1 });
      }

      return (): void => {
        const entry = bound.get(video);
        if (!entry) return;
        entry.owners -= 1;
        if (entry.owners > 0) return;
        bound.delete(video);
        entry.session.unbind();
      };
    },
  });

  const unmountControl = mountControl(pageDocument, {
    id: 'audio-compressor',
    target: 'player',
    order: 40,
    content: (host) => {
      const video = getPlayerVideo(host);
      return video ? <AudioCompressorButton session={getSession(video)} /> : null;
    },
  });

  const onWheel = (event: WheelEvent): void => {
    for (const { session } of bound.values()) {
      if (session.contains(event.target) && session.handleWheel(event)) return;
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!config.shortcut || !matchesKeyboardShortcut(event, config.shortcut)) return;
    const video = getActivePlayerVideo(bound.keys(), pageDocument);
    const entry = video ? bound.get(video) : undefined;
    if (!entry) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    entry.session.toggle();
  };

  const events = new AbortController();
  const { signal } = events;
  pageDocument.addEventListener('wheel', onWheel, { signal, capture: true, passive: false });
  pageDocument.addEventListener('keydown', onKeyDown, { signal, capture: true });

  return (): void => {
    events.abort();
    unmountControl();
    stopPlayers();
    stopConfig();
    bound.forEach(({ session }) => session.unbind());
    bound.clear();
  };
}
