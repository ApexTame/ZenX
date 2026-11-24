import type { VodProgressRecord } from '~/types/playback';

export interface VodProgressStore {
  get: (videoId: string) => VodProgressRecord | null | undefined;
  set: (videoId: string, progress: VodProgressRecord | null) => void;
  subscribe: (videoId: string, listener: () => void) => () => void;
  destroy: () => void;
}

export function createVodProgressStore(): VodProgressStore {
  const records = new Map<string, VodProgressRecord | null>();
  const listeners = new Map<string, Set<() => void>>();
  return {
    get: (videoId) => records.get(videoId),
    set: (videoId, progress): void => {
      records.set(videoId, progress);
      listeners.get(videoId)?.forEach((listener) => listener());
    },
    subscribe: (videoId, listener) => {
      let subscribers = listeners.get(videoId);
      if (!subscribers) {
        subscribers = new Set();
        listeners.set(videoId, subscribers);
      }
      subscribers.add(listener);
      return (): void => {
        subscribers.delete(listener);
        if (!subscribers.size) listeners.delete(videoId);
      };
    },
    destroy: (): void => {
      records.clear();
      listeners.clear();
    },
  };
}
