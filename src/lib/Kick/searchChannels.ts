import { asRecord } from '~/common/objects';

export interface KickChannelSuggestion {
  slug: string;
  username: string;
  avatarUrl: string;
  isLive: boolean;
}

export async function searchChannels(query: string, signal: AbortSignal): Promise<KickChannelSuggestion[]> {
  const url = new URL('https://search.kick.com/api/v1/search');
  url.searchParams.set('query', query.trim().slice(0, 100));
  const response = await fetch(url, { credentials: 'include', signal });
  if (!response.ok) throw new Error(`Channel search failed (${response.status}).`);
  const payload = asRecord(await response.json());
  const channels = asRecord(payload?.data)?.channels;
  if (!Array.isArray(channels)) throw new Error('Kick returned an invalid channel search.');
  const suggestions = new Map<string, KickChannelSuggestion>();
  for (const value of channels) {
    const channel = asRecord(value);
    if (typeof channel?.slug !== 'string' || !/^[a-z0-9_-]{1,100}$/u.test(channel.slug)) continue;
    suggestions.set(channel.slug, {
      slug: channel.slug,
      username: typeof channel.username === 'string' ? channel.username : channel.slug,
      avatarUrl:
        typeof channel.profile_picture === 'string' && channel.profile_picture.startsWith('https://')
          ? channel.profile_picture
          : '',
      isLive: channel.is_live === true,
    });
  }
  return [...suggestions.values()];
}
