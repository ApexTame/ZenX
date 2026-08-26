import { database } from '~/db/idb';
import type { ModerationHideRecord } from '~/db/idb';

export type { ModerationHideRecord } from '~/db/idb';

const moderatedChannelListeners = new Set<() => void>();

function notifyModeratedChannels(): void {
  moderatedChannelListeners.forEach((listener) => listener());
}

function getHideKey(channelSlug: string, kind: ModerationHideRecord['kind'], target: string): string {
  return `${channelSlug.toLocaleLowerCase()}:${kind}:${target.toLocaleLowerCase()}`;
}

export function subscribeModeratedChannels(listener: () => void): () => void {
  moderatedChannelListeners.add(listener);
  return (): void => {
    moderatedChannelListeners.delete(listener);
  };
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
  notifyModeratedChannels();
}

export async function deleteModeratedChannel(slug: string): Promise<void> {
  await database.moderatedChannels.delete(slug);
  notifyModeratedChannels();
}

export async function hideModeratedMessage(channelSlug: string, messageId: string): Promise<void> {
  const normalizedChannel = channelSlug.toLocaleLowerCase();
  await database.moderationHides.put({
    key: getHideKey(normalizedChannel, 'message', messageId),
    channelSlug: normalizedChannel,
    kind: 'message',
    target: messageId,
    performedAt: null,
  });
}

export async function hideModeratedUser(channelSlug: string, username: string): Promise<void> {
  const normalizedChannel = channelSlug.toLocaleLowerCase();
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
    const records = await database.moderationHides
      .where('channelSlug')
      .equals(channelSlug.toLocaleLowerCase())
      .toArray();
    const now = Date.now();
    const normalized = records.map((record) =>
      record.kind === 'user' && !Number.isFinite(record.performedAt) ? { ...record, performedAt: now } : record,
    );
    if (normalized.some((record, index) => record !== records[index])) {
      await database.moderationHides.bulkPut(normalized);
    }
    return normalized;
  } catch {
    return [];
  }
}
