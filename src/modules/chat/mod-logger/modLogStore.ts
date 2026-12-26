import { mergeAutoModeration } from '~/common/chat/moderation';
import type { ChatTimeline } from '~/common/chat/chatTimeline';
import type { ModerationLogEntry } from '~/modules/chat/mod-logger/modLogEntries';

const entryLimit = 500;
const seenLimit = 2_000;
const nukeEchoWindowMs = 15_000;

type DeletedLogEntry = Extract<ModerationLogEntry, { kind: 'deleted' }>;
type Sanction = Extract<ModerationLogEntry, { moderator: string }>;

function mergeNukeEcho(first: Sanction, second: Sanction): Sanction | null {
  const local = first.nukeDispatchedAt !== undefined ? first : second;
  const live = local === first ? second : first;
  if (local.nukeDispatchedAt === undefined || live.nukeDispatchedAt !== undefined) return null;
  if (live.kind !== local.kind || !local.moderator || live.moderator.toLowerCase() !== local.moderator.toLowerCase())
    return null;
  if (live.kind === 'timeout' && local.kind === 'timeout' && live.duration !== local.duration) return null;
  if (live.receivedAt < local.nukeDispatchedAt || live.receivedAt > local.nukeDispatchedAt + nukeEchoWindowMs)
    return null;
  if ('message' in live && !live.message && 'message' in local) return { ...live, message: local.message };
  return live;
}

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
  const unpaired = new Map<string, Sanction>();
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
    if ('moderator' in entry) {
      // Pair only the most recent action for this user, once, in either arrival order.
      const key = entry.username.toLowerCase();
      const previous = unpaired.get(key);
      if (previous) {
        const merged = mergeNukeEcho(previous, entry);
        if (merged) {
          unpaired.delete(key);
          if (merged === previous) return;
          const next = entries.slice();
          next[next.indexOf(previous)] = merged;
          entries = next;
          publish();
          return;
        }
      }
      unpaired.set(key, entry);
    }
    const oldest = entries[entryLimit - 1];
    if (oldest && 'moderator' in oldest) {
      const key = oldest.username.toLowerCase();
      if (unpaired.get(key) === oldest) unpaired.delete(key);
    }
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
      unpaired.clear();
      publish();
    },
  };
}
