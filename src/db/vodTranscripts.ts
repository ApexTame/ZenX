import { database, pruneOldestRecords } from '~/db/idb';
import type { RawVttCue } from '~/modules/chat/chat-search/core/transcript/transcriptTypes';

export interface VodTranscriptCacheRecord {
  key: string;
  videoId: string;
  trackId: string;
  language: string;
  title: string;
  duration: number;
  cues: RawVttCue[];
  updatedAt: number;
}

const MaxCachedVodTranscripts = 40;
// v6 stores roll-up captions without repeated rows. Older records contain every row twice.
const CacheSchemaVersion = 6;

function createVodTranscriptCacheKey(videoId: string, trackId: string): string {
  return `v${CacheSchemaVersion}:${videoId.toLowerCase()}:${trackId.toLowerCase()}`;
}

export async function getCachedVodTranscript(
  videoId: string,
  trackId: string,
): Promise<VodTranscriptCacheRecord | null> {
  try {
    const key = createVodTranscriptCacheKey(videoId, trackId);
    const record = await database.vodTranscripts.get(key);
    if (!record || !Array.isArray(record.cues) || record.cues.length === 0) return null;
    // Touch updatedAt for LRU ordering without blocking reads.
    database.vodTranscripts.update(key, { updatedAt: Date.now() }).catch(() => undefined);
    return record;
  } catch {
    return null;
  }
}

export async function getCachedVodTranscriptByVideoId(videoId: string): Promise<VodTranscriptCacheRecord | null> {
  try {
    const prefix = `v${CacheSchemaVersion}:${videoId.toLowerCase()}:`;
    const records = await database.vodTranscripts.where('key').startsWith(prefix).toArray();
    let newest: VodTranscriptCacheRecord | null = null;
    for (const record of records) {
      if (!Array.isArray(record.cues) || record.cues.length === 0) continue;
      if (!newest || record.updatedAt > newest.updatedAt) newest = record;
    }
    if (newest) {
      database.vodTranscripts.update(newest.key, { updatedAt: Date.now() }).catch(() => undefined);
    }
    return newest;
  } catch {
    return null;
  }
}

export async function saveCachedVodTranscript(
  record: Omit<VodTranscriptCacheRecord, 'key' | 'updatedAt'>,
): Promise<void> {
  if (!record.cues.length) return;
  try {
    const key = createVodTranscriptCacheKey(record.videoId, record.trackId);
    await database.vodTranscripts.put({
      ...record,
      key,
      updatedAt: Date.now(),
    });
    await pruneOldestRecords(database.vodTranscripts, 'updatedAt', MaxCachedVodTranscripts);
  } catch {
    // Ignore storage quota or IndexedDB restrictions; in-memory transcript still works.
  }
}
