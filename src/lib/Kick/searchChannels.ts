import { asRecord, readHttpsUrl } from '~/common/objects';
import { KickApi, kickJson } from '~/lib/Kick/request';

export interface KickChannelSuggestion {
  slug: string;
  username: string;
  avatarUrl: string;
  isLive: boolean;
}

export async function searchChannels(query: string, signal: AbortSignal): Promise<KickChannelSuggestion[]> {
  const url = new URL(`${KickApi.searchOrigin}/api/v1/search`);
  url.searchParams.set('query', query.trim().slice(0, 100));
  const payload = asRecord(
    await kickJson(url, {
      webPlatform: false,
      signal,
      errorLabel: 'Channel search failed',
    }),
  );
  const channels = asRecord(payload?.data)?.channels;
  if (!Array.isArray(channels)) throw new Error('Kick returned an invalid channel search.');
  const suggestions = new Map<string, KickChannelSuggestion>();
  for (const value of channels) {
    const channel = asRecord(value);
    if (typeof channel?.slug !== 'string' || !/^[a-z0-9_-]{1,100}$/u.test(channel.slug)) continue;
    suggestions.set(channel.slug, {
      slug: channel.slug,
      username: typeof channel.username === 'string' ? channel.username : channel.slug,
      avatarUrl: readHttpsUrl(channel, 'profile_picture') ?? '',
      isLive: channel.is_live === true,
    });
  }
  return [...suggestions.values()];
}
