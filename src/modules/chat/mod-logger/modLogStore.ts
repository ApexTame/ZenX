import { mergeAutoModeration } from '~/common/chat/moderation';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { ModerationLogEntry } from '~/modules/chat/mod-logger/modLogEntries';

const entryLimit = 500;
const seenLimit = 2_000;

type DeletedLogEntry = Extract<ModerationLogEntry, { kind: 'deleted' }>;

function upgradeDeletedEntry(
  entries: readonly ModerationLogEntry[],
  incoming: DeletedLogEntry,
): readonly ModerationLogEntry[] {
  const index = entries.findIndex((existing) => existing.kind === 'deleted' && existing.id === incoming.id);
  const existing = index >= 0 ? entries[index] : undefined;
  if (!existing || existing.kind !== 'deleted') return entries;

  const autoModeration = mergeAutoModeration(existing.autoModeration, incoming.autoModeration);
  const message = existing.message ?? incoming.message;
  if (autoModeration === existing.autoModeration && message === existing.message) return entries;

  const next = entries.slice();
  next[index] = {
    ...existing,
    message,
    ...(autoModeration ? { autoModeration } : {}),
  };
  return next;
}

/** A chat session keeps confirmed actions independently of its visible feed. */
export function createModerationLogStore() {
  let entries: readonly ModerationLogEntry[] = [];
  const seen = new Set<string>();
  const listeners = new Set<() => void>();
  const publish = (): void => listeners.forEach((listener) => listener());
  const record = (entry: ModerationLogEntry): void => {
    if (seen.has(entry.id)) {
      if (entry.kind !== 'deleted') return;
      const upgraded = upgradeDeletedEntry(entries, entry);
      if (upgraded === entries) return;
      entries = upgraded;
      publish();
      return;
    }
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
