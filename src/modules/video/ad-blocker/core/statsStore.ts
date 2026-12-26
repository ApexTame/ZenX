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
  BlockedAdSegment,
} from './types';

const EmptyTotals: AdBlockerTotals = {
  live: 0,
  vod: 0,
  endStream: 0,
  banners: 0,
  seconds: 0,
};

const HistoryRetentionLimit = 1_000;
const HistoryDisplayLimit = 30;
// Independent of history retention; segments older than these receipts may be counted again.
const SegmentReceiptLimit = 50_000;
const MaxSegmentsPerReport = 4_096;
const MaxSegmentDurationSeconds = 600;
const MaxSegmentIdLength = 2_048;

const listeners = new Set<() => void>();
let snapshot: AdBlockerStats = {
  ...EmptyTotals,
  last: null,
  loading: true,
  error: null,
  history: [],
};
let dbSubscription: Subscription | null = null;
let writeQueue = Promise.resolve();

function publish(next: AdBlockerStats): void {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function readConfirmedTotals(record?: AdBlockerTotalsRecord): AdBlockerTotals {
  if (!record) return { ...EmptyTotals };
  if (!record.confirmed) {
    // Legacy native counts tracked source switches and empty placements before confirmed counting.
    return { ...EmptyTotals, vod: record.vod, seconds: record.seconds };
  }
  return {
    live: record.live,
    vod: record.vod,
    endStream: record.endStream,
    banners: record.banners,
    seconds: record.seconds,
  };
}

function startObserving(): void {
  if (dbSubscription || !listeners.size) return;

  dbSubscription = liveQuery(() =>
    database.transaction('r', database.adBlockerTotals, database.adBlockerHistory, async () => {
      const totals = await database.adBlockerTotals.get('lifetime');
      const history = await database.adBlockerHistory
        .orderBy('occurredAt')
        .reverse()
        .filter((event) => event.confirmed === true || event.kind === 'vod')
        .limit(HistoryDisplayLimit)
        .toArray();
      return { totals, history };
    }),
  ).subscribe({
    next: ({ totals, history }) => {
      // Keep `last` scoped to local blocking actions so saved or other-tab events never trigger notices.
      publish({
        ...snapshot,
        ...readConfirmedTotals(totals),
        history,
        loading: false,
        error: null,
      });
    },
    error: () => {
      dbSubscription = null;
      publish({ ...snapshot, loading: false, error: "Couldn't load saved ad blocker activity." });
    },
  });
}

function enqueueWrite(operation: () => Promise<unknown>): void {
  writeQueue = writeQueue.then(operation).then(
    () => startObserving(),
    () => {
      publish({
        ...snapshot,
        loading: false,
        error: "Couldn't save ad blocker activity. Saved totals are unchanged.",
      });
    },
  );
}

async function persistHistoryRecord(event: AdBlockerHistoryRecord): Promise<void> {
  const current = readConfirmedTotals(await database.adBlockerTotals.get('lifetime'));

  await database.adBlockerTotals.put({
    ...current,
    id: 'lifetime',
    confirmed: true,
    [event.kind]: current[event.kind] + event.count,
    seconds: current.seconds + event.seconds,
  });

  await database.adBlockerHistory.add(event);

  const excess = (await database.adBlockerHistory.count()) - HistoryRetentionLimit;
  if (excess > 0) {
    await database.adBlockerHistory.orderBy('occurredAt').limit(excess).delete();
  }
}

async function hashSegmentFingerprint(kind: 'live' | 'vod', channel: string, segmentId: string): Promise<string> {
  const payload = new TextEncoder().encode(JSON.stringify([kind, channel.toLowerCase(), segmentId]));
  const digest = await crypto.subtle.digest('SHA-256', payload);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function deduplicateSegments(segments: BlockedAdSegment[]): Map<string, number> | null {
  if (!segments.length || segments.length > MaxSegmentsPerReport) return null;

  const unique = new Map<string, number>();
  for (const { id, duration } of segments) {
    const validId = id.length > 0 && id.length <= MaxSegmentIdLength && !/[?#]/u.test(id);
    const validDuration = Number.isFinite(duration) && duration > 0 && duration <= MaxSegmentDurationSeconds;
    if (!validId || !validDuration) return null;
    unique.set(id, duration);
  }
  return unique;
}

export const adBlockerStats = {
  getSnapshot: (): AdBlockerStats => snapshot,

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    startObserving();

    return (): void => {
      listeners.delete(listener);
      if (!listeners.size) {
        dbSubscription?.unsubscribe();
        dbSubscription = null;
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
    confirmed: true,
    occurredAt: Date.now(),
    kind,
    channel,
    count,
    seconds,
    ...(phase ? { phase } : {}),
  };

  publish({ ...snapshot, last: event });
  enqueueWrite(() =>
    database.transaction('rw', database.adBlockerTotals, database.adBlockerHistory, () => persistHistoryRecord(event)),
  );
}

export function recordAdSegments(
  kind: 'live' | 'vod',
  channel: string,
  segments: BlockedAdSegment[],
  path?: string,
): void {
  const unique = deduplicateSegments(segments);
  if (!unique) return;

  const phase = kind === 'vod' && segments.every((segment) => segment.preroll === true) ? 'preroll' : 'stream';
  const occurredAt = Date.now();
  enqueueWrite(async () => {
    // Compute SHA-256 hashes before opening the IndexedDB transaction so Web Crypto cannot leave it idle.
    const hashed = await Promise.all(
      [...unique].map(async ([id, duration]) => ({
        fingerprint: await hashSegmentFingerprint(kind, channel, id),
        duration,
      })),
    );

    const committed = await database.transaction(
      'rw',
      database.adBlockerTotals,
      database.adBlockerHistory,
      database.adBlockerSegmentReceipts,
      async () => {
        const existing = await database.adBlockerSegmentReceipts.bulkGet(hashed.map((item) => item.fingerprint));
        const fresh = hashed.filter((_, index) => !existing[index]);
        if (!fresh.length) return null;

        const event: AdBlockerHistoryRecord = {
          id: crypto.randomUUID(),
          confirmed: true,
          occurredAt,
          kind,
          channel,
          count: fresh.length,
          seconds: fresh.reduce((total, segment) => total + segment.duration, 0),
          phase,
          ...(path ? { path } : {}),
        };

        await database.adBlockerSegmentReceipts.bulkAdd(fresh.map(({ fingerprint }) => ({ fingerprint, occurredAt })));
        await persistHistoryRecord(event);

        const excess = (await database.adBlockerSegmentReceipts.count()) - SegmentReceiptLimit;
        if (excess > 0) {
          await database.adBlockerSegmentReceipts.orderBy('occurredAt').limit(excess).delete();
        }

        return event;
      },
    );

    // Only newly committed local actions trigger player notices.
    if (committed) publish({ ...snapshot, last: committed });
  });
}

export function resetAdBlockerStats(): void {
  publish({ ...snapshot, last: null });
  enqueueWrite(async () => {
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
    publish({ ...snapshot, last: null });
  });
}
