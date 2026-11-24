import type { FollowedChannel } from '~/types/channel';

export function normalizeFollowedChannelSlug(value: string): string {
  return value
    .trim()
    .replace(/^\/+|\/+$/gu, '')
    .toLocaleLowerCase();
}

export function matchesFollowedChannel(name: string, slug: string, query: string): boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return true;
  return (
    name.toLocaleLowerCase().includes(normalizedQuery) || normalizeFollowedChannelSlug(slug).includes(normalizedQuery)
  );
}

export function sortFollowingChannels(channels: readonly FollowedChannel[], ascending: boolean): FollowedChannel[] {
  return channels.toSorted((first, second) => {
    if (first.isLive !== second.isLive) return Number(second.isLive) - Number(first.isLive);
    if (!first.isLive) return 0;
    const difference = first.viewerCount - second.viewerCount;
    return (ascending ? difference : -difference) || first.channelSlug.localeCompare(second.channelSlug);
  });
}
