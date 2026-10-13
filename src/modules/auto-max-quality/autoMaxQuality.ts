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

function bindPlayer(player: QualityPlayer): () => void {
  let active = true;
  const apply = (): void => {
    // Run after Kick's own readiness listeners have restored its saved quality.
    queueMicrotask(() => {
      if (!active) return;
      try {
        const qualities = player.getQualities().filter((quality) => quality.height > 0);
        if (!qualities.length) return;
        const highest = qualities.reduce((best, quality) => (compareQuality(quality, best) > 0 ? quality : best));
        const current = player.getQuality();
        if (player.isAutoQualityMode() || !current || compareQuality(current, highest) !== 0) {
          player.setQuality(highest);
        }
      } catch {
        // A loading or replaced player can be unavailable until its next readiness event.
      }
    });
  };
  const events = ['Ready', 'Playing'];
  events.forEach((event) => player.addEventListener(event, apply));
  apply();
  return (): void => {
    active = false;
    events.forEach((event) => player.removeEventListener(event, apply));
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
