import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { ModerationLogEntry } from '~/modules/chat/mod-logger/modLogEntries';

const entryLimit = 500;
const seenLimit = 2_000;

/** A chat session keeps confirmed actions independently of its visible feed. */
export function createModerationLogStore() {
  let entries: readonly ModerationLogEntry[] = [];
  const seen = new Set<string>();
  const listeners = new Set<() => void>();
  const publish = (): void => listeners.forEach((listener) => listener());
  const record = (entry: ModerationLogEntry): void => {
    if (seen.has(entry.id)) return;
    seen.add(entry.id);
    if (seen.size > seenLimit) seen.delete(seen.values().next().value!);
    entries = [entry, ...entries].slice(0, entryLimit);
    publish();
  };

  return {
    getEntries: (): readonly ModerationLogEntry[] => entries,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    start: (timeline: ChatTimeline): (() => void) => timeline.subscribeModeration(record),
    clear(): void {
      if (!entries.length) return;
      entries = [];
      publish();
    },
  };
}
