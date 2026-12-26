import type { FollowedChannel } from '~/types/channel';

export function normalizeFollowedChannelSlug(value: string): string {
  return value
    .trim()
    .replace(/^\/+|\/+$/gu, '')
    .toLocaleLowerCase();
}

export function matchesFollowedChannel(query: string): (channel: FollowedChannel) => boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  return ({ username, channelSlug }) =>
    !normalizedQuery ||
    username.toLocaleLowerCase().includes(normalizedQuery) ||
    normalizeFollowedChannelSlug(channelSlug).includes(normalizedQuery);
}

export function sortFollowingChannels(channels: readonly FollowedChannel[], ascending: boolean): FollowedChannel[] {
  return channels.toSorted((first, second) => {
    if (first.isLive !== second.isLive) return Number(second.isLive) - Number(first.isLive);
    if (!first.isLive) return 0;
    const difference = first.viewerCount - second.viewerCount;
    return (ascending ? difference : -difference) || first.channelSlug.localeCompare(second.channelSlug);
  });
}
