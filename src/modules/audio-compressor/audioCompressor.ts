import { asRecord } from '~/common/objects';
import { watchReactComponents } from '~/composables/UseReactHook';
import { getPlayerHost } from '~/composables/usePlayerHost';
import { readModuleSetting, subscribeModuleSetting, subscribeModuleSettingPreview } from '~/db/moduleSettings';
import { CompressorPlayer } from '~/modules/audio-compressor/compressorPlayer';
import type { CompressorConfiguration } from '~/modules/audio-compressor/compressorPlayer';
import type { CompressorNativePlayer } from '~/modules/audio-compressor/compressorVolume';

function isNativePlayer(value: unknown): value is CompressorNativePlayer {
  const player = asRecord(value);
  return ['getHTMLVideoElement', 'getVolume', 'setVolume', 'setMuted'].every(
    (key) => typeof player?.[key] === 'function',
  );
}

export function getCompressorShortcut(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>,
): string {
  const key = event.key === ' ' ? 'space' : event.key === '+' ? 'plus' : event.key.toLowerCase();
  return [event.ctrlKey && 'ctrl', event.altKey && 'alt', event.shiftKey && 'shift', event.metaKey && 'meta', key]
    .filter(Boolean)
    .join('+');
}

class AudioCompressor {
  private configuration: CompressorConfiguration = {
    enabledByDefault: false,
    shortcut: '',
    gainEnabled: false,
    forceVolume: false,
    gain: 1,
    minGain: 0,
    maxGain: 2,
    gainScroll: 0,
    scrollStep: 0.05,
    threshold: -50,
    knee: 40,
    ratio: 12,
    attack: 0,
    release: 0.25,
  };
  private players = new WeakMap<HTMLVideoElement, CompressorPlayer>();
  private mounted = new Map<CompressorPlayer, number>();

  getPlayer(video: HTMLVideoElement): CompressorPlayer {
    let player = this.players.get(video);
    if (!player) {
      player = new CompressorPlayer(video, this.configuration);
      this.players.set(video, player);
    }
    return player;
  }

  updateConfiguration(update: Partial<CompressorConfiguration>): void {
    this.configuration = { ...this.configuration, ...update };
    this.mounted.forEach((_owners, player) => player.updateConfiguration(this.configuration));
  }

  start(pageDocument: Document): () => void {
    const identities = new WeakMap<object, number>();
    let sequence = 0;
    const identify = (value: object): number => {
      if (!identities.has(value)) identities.set(value, ++sequence);
      return identities.get(value)!;
    };
    const stopPlayers = watchReactComponents<
      { videoPlayer?: unknown },
      { native: CompressorNativePlayer; video: HTMLVideoElement; host: HTMLElement }
    >({
      document: pageDocument,
      identify: (fiber) => {
        const native = fiber.memoizedProps?.videoPlayer;
        if (!isNativePlayer(native)) return null;
        const video = native.getHTMLVideoElement();
        if (!(video instanceof HTMLVideoElement) || !video.isConnected || video.id !== 'video-player') return null;
        const host = getPlayerHost(video);
        return host
          ? { key: `${identify(native)}:${identify(video)}:${identify(host)}`, data: { native, video, host } }
          : null;
      },
      hook: (_fiber, { native, video, host }) => {
        const player = this.getPlayer(video);
        const owners = this.mounted.get(player) ?? 0;
        if (!owners) {
          player.updateConfiguration(this.configuration);
          player.bind(native, host);
        }
        this.mounted.set(player, owners + 1);
        return (): void => {
          const remaining = (this.mounted.get(player) ?? 1) - 1;
          if (remaining) this.mounted.set(player, remaining);
          else {
            this.mounted.delete(player);
            player.unbind();
          }
        };
      },
    });
    const updateStep = (value: unknown): void => {
      this.updateConfiguration({
        scrollStep: typeof value === 'number' && Number.isFinite(value) ? Math.max(1, Math.min(10, value)) / 100 : 0.05,
      });
    };
    updateStep(readModuleSetting('volume-on-mouse-wheel-step'));
    const stopStep = subscribeModuleSetting('volume-on-mouse-wheel-step', updateStep);
    const stopPreview = subscribeModuleSettingPreview('volume-on-mouse-wheel-step', updateStep);
    const onWheel = (event: WheelEvent): void => {
      for (const player of this.mounted.keys()) {
        if (player.contains(event.target) && player.handleWheel(event)) return;
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target;
      if (
        event.repeat ||
        (target instanceof HTMLElement &&
          (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)))
      )
        return;
      const key = getCompressorShortcut(event);
      if (!this.configuration.shortcut || key !== this.configuration.shortcut.toLowerCase()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.mounted.forEach((_owners, player) => {
        player.toggle();
      });
    };
    const events = new AbortController();
    const { signal } = events;
    pageDocument.addEventListener('wheel', onWheel, { signal, capture: true, passive: false });
    pageDocument.addEventListener('keydown', onKeyDown, { signal, capture: true });
    return (): void => {
      stopPlayers();
      stopStep();
      stopPreview();
      events.abort();
    };
  }
}

export const audioCompressor = new AudioCompressor();
