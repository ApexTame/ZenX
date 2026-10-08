import { database } from '~/db/idb';
import type { ChatEmote, EmoteCacheRecord, EmoteLoadResult } from '~/types/emotes';

const maximumRecords = 64;
const memory = new Map<string, EmoteCacheRecord>();
let writes = Promise.resolve();

export function getCachedEmotes(key: string): EmoteCacheRecord | undefined {
  return memory.get(key);
}

export async function readCachedEmotes(key: string): Promise<EmoteCacheRecord | undefined> {
  if (memory.has(key)) return memory.get(key);
  try {
    const stored = await database.emoteCache.get(key);
    if (memory.has(key)) return memory.get(key);
    if (!stored || !Array.isArray(stored.emotes) || !Number.isFinite(stored.updatedAt)) return undefined;
    remember(stored);
    return stored;
  } catch {
    return undefined;
  }
}

function remember(record: EmoteCacheRecord): void {
  memory.delete(record.key);
  memory.set(record.key, record);
  if (memory.size > maximumRecords) memory.delete(memory.keys().next().value!);
}

export function cacheEmotes(key: string, result: EmoteLoadResult, updatedAt: number): void {
  // Entitlements belong to the current viewer. Disk data must never grant subscriber access.
  const safeEmotes: ChatEmote[] = result.emotes
    .filter((emote) => emote.scope !== 'other-channel')
    .map((emote) => (emote.subscriberOnly ? { ...emote, locked: true } : emote));
  const record = { ...result, key, updatedAt, emotes: safeEmotes };
  remember(record);
  writes = writes
    .then(async () => {
      await database.transaction('rw', database.emoteCache, async () => {
        await database.emoteCache.put(record);
        const excess = (await database.emoteCache.count()) - maximumRecords;
        if (excess > 0) {
          const keys = await database.emoteCache.orderBy('updatedAt').limit(excess).primaryKeys();
          await database.emoteCache.bulkDelete(keys);
        }
      });
    })
    .catch(() => undefined);
}
