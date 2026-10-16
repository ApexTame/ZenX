import { liveQuery } from 'dexie';
import type { Subscription } from 'dexie';
import { database } from '~/db/idb';
import type {
  AdBlockEvent,
  AdBlockKind,
  AdBlockerHistoryRecord,
  AdBlockerStats,
  AdBlockerTotals,
} from './adBlockerState';

const emptyTotals: AdBlockerTotals = { live: 0, vod: 0, endStream: 0, banners: 0, seconds: 0 };
const listeners = new Set<() => void>();
let stats: AdBlockerStats = { ...emptyTotals, last: null, loading: true, error: null, history: [] };
let subscription: Subscription | null = null;
let writes = Promise.resolve();

function publish(next: AdBlockerStats): void {
  stats = next;
  listeners.forEach((listener) => listener());
}

function observe(): void {
  if (subscription || !listeners.size) return;
  subscription = liveQuery(() =>
    database.transaction('r', database.adBlockerTotals, database.adBlockerHistory, async () => {
      const totals = await database.adBlockerTotals.get('lifetime');
      const history = await database.adBlockerHistory.orderBy('occurredAt').reverse().limit(30).toArray();
      return { totals, history };
    }),
  ).subscribe({
    next: ({ totals, history }) => {
      // `last` belongs only to local blocking actions, never saved or other-tab activity.
      publish({ ...stats, ...(totals ?? emptyTotals), history, loading: false, error: null });
    },
    error: () => {
      subscription = null;
      publish({ ...stats, loading: false, error: "Couldn't load saved ad blocker activity." });
    },
  });
}

function persist(operation: () => Promise<unknown>): void {
  writes = writes.then(operation).then(
    () => {
      observe();
    },
    () => {
      publish({ ...stats, loading: false, error: "Couldn't save ad blocker activity. Saved totals are unchanged." });
    },
  );
}

export const adBlockerStats = {
  getSnapshot: (): AdBlockerStats => stats,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    observe();
    return (): void => {
      listeners.delete(listener);
      if (!listeners.size) {
        subscription?.unsubscribe();
        subscription = null;
      }
    };
  },
};

export function recordAdBlock(
  kind: AdBlockKind,
  channel: string,
  count = 1,
  seconds = 0,
  phase?: AdBlockEvent['phase'],
): void {
  if (!Number.isFinite(count) || count <= 0 || !Number.isFinite(seconds) || seconds < 0) return;
  const event: AdBlockerHistoryRecord = {
    id: crypto.randomUUID(),
    occurredAt: Date.now(),
    kind,
    channel,
    count,
    seconds,
    ...(phase ? { phase } : {}),
  };
  publish({ ...stats, last: event });
  persist(() =>
    database.transaction('rw', database.adBlockerTotals, database.adBlockerHistory, async () => {
      const totals = (await database.adBlockerTotals.get('lifetime')) ?? { id: 'lifetime' as const, ...emptyTotals };
      await database.adBlockerTotals.put({
        ...totals,
        [kind]: totals[kind] + count,
        seconds: totals.seconds + seconds,
      });
      await database.adBlockerHistory.add(event);
      const excess = (await database.adBlockerHistory.count()) - 1_000;
      if (excess > 0) await database.adBlockerHistory.orderBy('occurredAt').limit(excess).delete();
    }),
  );
}

export function resetAdBlockerStats(): void {
  publish({ ...stats, last: null });
  persist(() =>
    database.transaction('rw', database.adBlockerTotals, database.adBlockerHistory, async () => {
      await database.adBlockerTotals.clear();
      await database.adBlockerHistory.clear();
    }),
  );
}
