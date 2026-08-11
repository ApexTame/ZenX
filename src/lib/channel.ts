import type { KickChannel } from '~/types/channel';
import type { SubscriberBadge } from '~/types/badges';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function isKickChannel(value: unknown): value is KickChannel {
  if (!value || typeof value !== 'object') return false;

  const channel = value as Partial<KickChannel>;
  return (
    typeof channel.id === 'number' &&
    typeof channel.user_id === 'number' &&
    typeof channel.slug === 'string' &&
    Boolean(channel.chatroom) &&
    typeof channel.chatroom?.id === 'number' &&
    typeof channel.chatroom.channel_id === 'number'
  );
}

export async function getChannel(slug: string, signal?: AbortSignal): Promise<KickChannel> {
  const response = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`, {
    credentials: 'include',
    signal,
  });

  if (!response.ok) {
    throw new Error(`Could not load the Kick channel (${response.status}).`);
  }

  const channel: unknown = await response.json();
  if (!isKickChannel(channel)) {
    throw new Error('Kick returned an invalid channel response.');
  }

  return channel;
}

export async function getSubscriberBadges(slug: string, signal: AbortSignal): Promise<SubscriberBadge[]> {
  try {
    const response = await fetch(`https://kick.com/api/v1/channels/${encodeURIComponent(slug)}`, {
      credentials: 'include',
      signal,
    });
    if (!response.ok) return [];

    const channel = asRecord(await response.json());
    const badges = channel?.subscriber_badges;
    if (!Array.isArray(badges)) return [];

    return badges
      .flatMap((value) => {
        const badge = asRecord(value);
        const id = Number(badge?.id);
        const months = Number(badge?.months);
        return Number.isSafeInteger(id) && id > 0 && Number.isFinite(months)
          ? [
              {
                id,
                months: Math.max(0, Math.trunc(months)),
                imageUrl: `https://files.kick.com/channel_subscriber_badges/${id}/original`,
              },
            ]
          : [];
      })
      .sort((first, second) => first.months - second.months);
  } catch (error) {
    if (signal.aborted) throw error;
    return [];
  }
}
