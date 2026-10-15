import { asRecord } from '~/common/objects';
import { watchReactComponents } from '~/composables/UseReactHook';

interface PlayerQuality {
  height: number;
  framerate?: number;
  bitrate?: number;
}

interface QualityPlayer {
  getHTMLVideoElement: () => HTMLVideoElement;
  getQualities: () => PlayerQuality[];
  getQuality: () => PlayerQuality | null;
  isAutoQualityMode: () => boolean;
  setQuality: (quality: PlayerQuality) => void;
  addEventListener: (event: string, listener: () => void) => void;
  removeEventListener: (event: string, listener: () => void) => void;
}

function isQualityPlayer(value: unknown): value is QualityPlayer {
  const player = asRecord(value);
  return (
    player !== null &&
    [
      'getHTMLVideoElement',
      'getQualities',
      'getQuality',
      'isAutoQualityMode',
      'setQuality',
      'addEventListener',
      'removeEventListener',
    ].every((method) => typeof player[method] === 'function')
  );
}

function compareQuality(first: PlayerQuality, second: PlayerQuality): number {
  return (
    first.height - second.height ||
    (first.framerate ?? 0) - (second.framerate ?? 0) ||
    (first.bitrate ?? 0) - (second.bitrate ?? 0)
  );
}

function highestQuality(qualities: PlayerQuality[]): PlayerQuality | null {
  let highest: PlayerQuality | null = null;
  for (const quality of qualities) {
    if (quality.height > 0 && (!highest || compareQuality(quality, highest) > 0)) highest = quality;
  }
  return highest;
}

function bindPlayer(player: QualityPlayer): () => void {
  let active = true;
  let requested: PlayerQuality | null = null;
  const apply = (): void => {
    // Run after Kick's own readiness listeners have restored its saved quality.
    queueMicrotask(() => {
      if (!active) return;
      try {
        const highest = highestQuality(player.getQualities());
        if (!highest) return;
        const current = player.getQuality();
        if (player.isAutoQualityMode() || !current || compareQuality(current, highest) !== 0) {
          if (requested && compareQuality(requested, highest) === 0) return;
          requested = highest;
          player.setQuality(highest);
        }
      } catch {
        // A loading or replaced player can be unavailable until its next readiness event.
      }
    });
  };
  const ready = (): void => {
    requested = null;
    apply();
  };
  player.addEventListener('Ready', ready);
  player.addEventListener('Playing', apply);
  apply();
  return (): void => {
    active = false;
    player.removeEventListener('Ready', ready);
    player.removeEventListener('Playing', apply);
  };
}

export function startAutoMaxQuality(pageDocument: Document = document): () => void {
  const identities = new WeakMap<QualityPlayer, string>();
  const players = new Map<QualityPlayer, { owners: number; dispose: () => void }>();
  let sequence = 0;
  return watchReactComponents<{ videoPlayer?: unknown }, QualityPlayer>({
    document: pageDocument,
    identify: (fiber) => {
      const player = fiber.memoizedProps?.videoPlayer;
      if (!isQualityPlayer(player)) return null;
      try {
        const video = player.getHTMLVideoElement();
        if (video?.ownerDocument !== pageDocument || !video.isConnected || video.id !== 'video-player') return null;
        let key = identities.get(player);
        if (!key) {
          key = `auto-max-quality:${++sequence}`;
          identities.set(player, key);
        }
        return { key, data: player };
      } catch {
        return null;
      }
    },
    hook: (_fiber, player) => {
      let entry = players.get(player);
      if (!entry) {
        entry = { owners: 0, dispose: bindPlayer(player) };
        players.set(player, entry);
      }
      const mounted = entry;
      mounted.owners += 1;
      return (): void => {
        mounted.owners -= 1;
        if (mounted.owners) return;
        mounted.dispose();
        players.delete(player);
      };
    },
  });
}
