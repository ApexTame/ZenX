import { liveQuery } from 'dexie';
import { database } from '~/db/idb';
import type { ModerationHideRecord } from '~/db/idb';
import { log } from '~/lib/logger';

export type { ModerationHideRecord } from '~/db/idb';

function normalizeChannel(channelSlug: string): string {
  return channelSlug.toLocaleLowerCase();
}

function getHideKey(channelSlug: string, kind: ModerationHideRecord['kind'], target: string): string {
  return `${normalizeChannel(channelSlug)}:${kind}:${target.toLocaleLowerCase()}`;
}

export async function getModeratedChannels(): Promise<string[]> {
  const channels = await database.moderatedChannels.toArray();
  return channels.map(({ slug }) => slug).sort();
}

export function subscribeModeratedChannels(listener: (channels: string[] | null) => void): () => void {
  const subscription = liveQuery(getModeratedChannels).subscribe({
    next: listener,
    error: (error: unknown) => {
      log.warn('Could not load moderated channels (site/kick)', error);
      listener(null);
    },
  });
  return () => subscription.unsubscribe();
}

export async function saveModeratedChannel(slug: string): Promise<void> {
  await database.moderatedChannels.put({ slug });
}

export async function deleteModeratedChannel(slug: string): Promise<void> {
  await database.moderatedChannels.delete(slug);
}

// Kick already accepted the action. A local history failure must not turn it into a failed action.
async function saveModerationHide(record: ModerationHideRecord): Promise<void> {
  try {
    await database.moderationHides.put(record);
  } catch (error) {
    log.warn('Could not save moderation hide (site/kick)', error);
  }
}

export async function hideModeratedMessage(channelSlug: string, messageId: string): Promise<void> {
  const normalizedChannel = normalizeChannel(channelSlug);
  await saveModerationHide({
    key: getHideKey(normalizedChannel, 'message', messageId),
    channelSlug: normalizedChannel,
    kind: 'message',
    target: messageId,
    performedAt: null,
  });
}

export async function hideModeratedUser(channelSlug: string, username: string): Promise<void> {
  const normalizedChannel = normalizeChannel(channelSlug);
  const normalizedUsername = username.toLocaleLowerCase();
  await saveModerationHide({
    key: getHideKey(normalizedChannel, 'user', normalizedUsername),
    channelSlug: normalizedChannel,
    kind: 'user',
    target: normalizedUsername,
    performedAt: Date.now(),
  });
}

export async function clearModeratedUser(channelSlug: string, username: string): Promise<void> {
  try {
    await database.moderationHides.delete(getHideKey(channelSlug, 'user', username));
  } catch (error) {
    log.warn('Could not clear moderation hide (site/kick)', error);
  }
}

export async function clearInactiveModerationHide(
  record: ModerationHideRecord,
  signal: AbortSignal,
): Promise<ModerationHideRecord | null> {
  try {
    return await database.transaction('rw', database.moderationHides, async () => {
      const current = await database.moderationHides.get(record.key);
      signal.throwIfAborted();
      if (!current) return null;
      // A new ban may have replaced this hide while Kick was checking the old one.
      if (Number.isFinite(current.performedAt) && current.performedAt !== record.performedAt) return current;
      await database.moderationHides.delete(record.key);
      signal.throwIfAborted();
      return null;
    });
  } catch (error) {
    signal.throwIfAborted();
    log.warn('Could not clear inactive moderation hide (site/kick)', error);
    return record;
  }
}

export async function getModerationHides(channelSlug: string): Promise<ModerationHideRecord[]> {
  try {
    const records = await database.moderationHides.where('channelSlug').equals(normalizeChannel(channelSlug)).toArray();
    const now = Date.now();
    const repairKeys: string[] = [];
    const normalized = records.map((record) => {
      if (record.kind === 'user' && !Number.isFinite(record.performedAt)) {
        repairKeys.push(record.key);
        return { ...record, performedAt: now };
      }
      return record;
    });
    if (repairKeys.length) {
      try {
        // Only repair rows that are still missing a timestamp. A live ban or unban may have intervened.
        await database.moderationHides
          .where('key')
          .anyOf(repairKeys)
          .filter((record) => !Number.isFinite(record.performedAt))
          .modify({ performedAt: now });
      } catch (error) {
        log.warn('Could not repair moderation timestamps (site/kick)', error);
      }
    }
    return normalized;
  } catch {
    return [];
  }
}
