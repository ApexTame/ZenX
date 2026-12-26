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
import { bindPlayerShortcut } from '~/modules/video/custom-seek-times/customSeekTimes';
import '~/assets/Scss/modules/audio-compressor.scss';

const nativePlayerMethods = ['getHTMLVideoElement', 'getVolume', 'setVolume', 'setMuted'] as const;

interface PlayerOwner {
  native: CompressorNativePlayer;
  host: HTMLElement;
}

interface BoundVideoEntry {
  session: CompressorSession;
  owners: Set<PlayerOwner>;
  active: PlayerOwner | null;
}

export function startAudioCompressor(pageDocument: Document = document): () => void {
  let config = readCompressorConfig();
  const sessions = new WeakMap<HTMLVideoElement, CompressorSession>();
  const bound = new Map<HTMLVideoElement, BoundVideoEntry>();
  const changed = new Set<HTMLVideoElement>();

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
    prop: 'videoPlayer',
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
    hook: (_fiber, owner) => {
      const { video } = owner;
      let entry = bound.get(video);
      if (!entry) {
        const session = getSession(video);
        session.updateConfig(config);
        entry = { session, owners: new Set(), active: null };
        bound.set(video, entry);
      }
      entry.owners.add(owner);
      changed.add(video);
      return (): void => {
        entry.owners.delete(owner);
        changed.add(video);
      };
    },
    afterSync: () => {
      // Reconcile once after stale fibers leave so a surviving owner can take over without rebinding on teardown.
      for (const video of changed) {
        changed.delete(video);
        const entry = bound.get(video)!;
        let next: PlayerOwner | null = null;
        for (const owner of entry.owners) next = owner;
        if (!next) {
          bound.delete(video);
          entry.session.unbind();
          continue;
        }
        if (entry.active?.native === next.native && entry.active.host === next.host) continue;
        if (entry.active) entry.session.unbind();
        entry.session.bind(next.native, next.host);
        entry.active = next;
      }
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

  const onKeyDown = (event: KeyboardEvent): void => {
    const video = getActivePlayerVideo(bound.keys(), pageDocument);
    const entry = video ? bound.get(video) : undefined;
    if (!entry) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    entry.session.toggle();
  };

  const stopShortcut = bindPlayerShortcut(pageDocument, () => config.shortcut, onKeyDown);

  return (): void => {
    stopShortcut();
    unmountControl();
    stopPlayers();
    changed.clear();
    stopConfig();
    bound.forEach(({ session }) => session.unbind());
    bound.clear();
  };
}
