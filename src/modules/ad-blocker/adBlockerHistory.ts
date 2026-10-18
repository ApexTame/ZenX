import { liveQuery } from 'dexie';
import type { Subscription } from 'dexie';
import { database } from '~/db/idb';
import type {
  AdBlockEvent,
  AdBlockKind,
  AdBlockerHistoryRecord,
  AdBlockerStats,
  AdBlockerTotals,
  AdBlockerTotalsRecord,
} from './adBlockerState';

const emptyTotals: AdBlockerTotals = { live: 0, vod: 0, endStream: 0, banners: 0, seconds: 0 };
const listeners = new Set<() => void>();
let stats: AdBlockerStats = { ...emptyTotals, last: null, loading: true, error: null, history: [] };
let subscription: Subscription | null = null;
let writes = Promise.resolve();
// Independent of history retention. Segments older than these 50,000 receipts can be counted again.
const segmentReceiptLimit = 50_000;

function confirmedTotals(totals?: AdBlockerTotalsRecord): AdBlockerTotals {
  return {
    ...emptyTotals,
    ...totals,
    // Older native counts tracked source switches and empty placements.
    ...(!totals?.confirmed ? { live: 0, endStream: 0, banners: 0 } : {}),
  };
}

function publish(next: AdBlockerStats): void {
  stats = next;
  listeners.forEach((listener) => listener());
}

function observe(): void {
  if (subscription || !listeners.size) return;
  subscription = liveQuery(() =>
    database.transaction('r', database.adBlockerTotals, database.adBlockerHistory, async () => {
      const totals = await database.adBlockerTotals.get('lifetime');
      const history = await database.adBlockerHistory
        .orderBy('occurredAt')
        .reverse()
        .filter((event) => event.confirmed === true || event.kind === 'vod')
        .limit(30)
        .toArray();
      return { totals, history };
    }),
  ).subscribe({
    next: ({ totals, history }) => {
      // `last` belongs only to local blocking actions, never saved or other-tab activity.
      publish({ ...stats, ...confirmedTotals(totals), history, loading: false, error: null });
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

async function saveEvent(event: AdBlockerHistoryRecord): Promise<void> {
  const totals = confirmedTotals(await database.adBlockerTotals.get('lifetime'));
  await database.adBlockerTotals.put({
    ...totals,
    id: 'lifetime',
    confirmed: true,
    [event.kind]: totals[event.kind] + event.count,
    seconds: totals.seconds + event.seconds,
  });
  await database.adBlockerHistory.add(event);
  const excess = (await database.adBlockerHistory.count()) - 1_000;
  if (excess > 0) await database.adBlockerHistory.orderBy('occurredAt').limit(excess).delete();
}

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
    confirmed: true,
    occurredAt: Date.now(),
    kind,
    channel,
    count,
    seconds,
    ...(phase ? { phase } : {}),
  };
  publish({ ...stats, last: event });
  persist(() =>
    database.transaction('rw', database.adBlockerTotals, database.adBlockerHistory, () => saveEvent(event)),
  );
}

export function recordAdSegments(
  kind: 'live' | 'vod',
  channel: string,
  segments: { id: string; duration: number }[],
  phase?: AdBlockEvent['phase'],
  path?: string,
): void {
  if (!segments.length || segments.length > 4096) return;
  const unique = new Map<string, number>();
  for (const { id, duration } of segments) {
    if (!id || id.length > 2048 || /[?#]/u.test(id) || !Number.isFinite(duration) || duration <= 0 || duration > 600)
      return;
    unique.set(id, duration);
  }
  const occurredAt = Date.now();
  persist(async () => {
    // Hash outside the IndexedDB transaction so Web Crypto cannot leave it idle.
    const receipts = await Promise.all(
      [...unique].map(async ([id, duration]) => {
        const digest = await crypto.subtle.digest(
          'SHA-256',
          new TextEncoder().encode(JSON.stringify([kind, channel.toLowerCase(), id])),
        );
        const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
        return { fingerprint, duration };
      }),
    );
    const event = await database.transaction(
      'rw',
      database.adBlockerTotals,
      database.adBlockerHistory,
      database.adBlockerSegmentReceipts,
      async () => {
        const saved = await database.adBlockerSegmentReceipts.bulkGet(receipts.map(({ fingerprint }) => fingerprint));
        const fresh = receipts.filter((_, index) => !saved[index]);
        if (!fresh.length) return null;
        const event: AdBlockerHistoryRecord = {
          id: crypto.randomUUID(),
          confirmed: true,
          occurredAt,
          kind,
          channel,
          count: fresh.length,
          seconds: fresh.reduce((seconds, segment) => seconds + segment.duration, 0),
          ...(phase ? { phase } : {}),
          ...(path ? { path } : {}),
        };
        await database.adBlockerSegmentReceipts.bulkAdd(fresh.map(({ fingerprint }) => ({ fingerprint, occurredAt })));
        await saveEvent(event);
        const excess = (await database.adBlockerSegmentReceipts.count()) - segmentReceiptLimit;
        if (excess > 0) await database.adBlockerSegmentReceipts.orderBy('occurredAt').limit(excess).delete();
        return event;
      },
    );
    // Only newly committed local actions trigger notices; duplicate reports and other tabs do not.
    if (event) publish({ ...stats, last: event });
  });
}

export function resetAdBlockerStats(): void {
  publish({ ...stats, last: null });
  persist(async () => {
    await database.transaction(
      'rw',
      database.adBlockerTotals,
      database.adBlockerHistory,
      database.adBlockerSegmentReceipts,
      async () => {
        await database.adBlockerTotals.clear();
        await database.adBlockerHistory.clear();
        await database.adBlockerSegmentReceipts.clear();
      },
    );
    publish({ ...stats, last: null });
  });
}
