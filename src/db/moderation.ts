import { createChangeNotifier, database } from '~/db/idb';
import type { ModerationHideRecord } from '~/db/idb';

export type { ModerationHideRecord } from '~/db/idb';

const moderatedChannelsNotifier = createChangeNotifier();

function normalizeChannel(channelSlug: string): string {
  return channelSlug.toLocaleLowerCase();
}

function getHideKey(channelSlug: string, kind: ModerationHideRecord['kind'], target: string): string {
  return `${normalizeChannel(channelSlug)}:${kind}:${target.toLocaleLowerCase()}`;
}

export function subscribeModeratedChannels(listener: () => void): () => void {
  return moderatedChannelsNotifier.subscribe(listener);
}

export async function getModeratedChannels(): Promise<string[]> {
  try {
    const channels = await database.moderatedChannels.toArray();
    return channels.map(({ slug }) => slug).sort();
  } catch {
    return [];
  }
}

export async function saveModeratedChannel(slug: string): Promise<void> {
  await database.moderatedChannels.put({ slug });
  moderatedChannelsNotifier.notify();
}

export async function deleteModeratedChannel(slug: string): Promise<void> {
  await database.moderatedChannels.delete(slug);
  moderatedChannelsNotifier.notify();
}

export async function hideModeratedMessage(channelSlug: string, messageId: string): Promise<void> {
  const normalizedChannel = normalizeChannel(channelSlug);
  await database.moderationHides.put({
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
  await database.moderationHides.put({
    key: getHideKey(normalizedChannel, 'user', normalizedUsername),
    channelSlug: normalizedChannel,
    kind: 'user',
    target: normalizedUsername,
    performedAt: Date.now(),
  });
}

export async function clearModeratedUser(channelSlug: string, username: string): Promise<void> {
  await database.moderationHides.delete(getHideKey(channelSlug, 'user', username));
}

export async function getModerationHides(channelSlug: string): Promise<ModerationHideRecord[]> {
  try {
    const records = await database.moderationHides.where('channelSlug').equals(normalizeChannel(channelSlug)).toArray();
    const now = Date.now();
    const repaired: ModerationHideRecord[] = [];
    const normalized = records.map((record) => {
      if (record.kind === 'user' && !Number.isFinite(record.performedAt)) {
        const next = { ...record, performedAt: now };
        repaired.push(next);
        return next;
      }
      return record;
    });
    if (repaired.length) await database.moderationHides.bulkPut(repaired);
    return normalized;
  } catch {
    return [];
  }
}
