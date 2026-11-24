import { useEffect, useMemo, useState } from 'react';
import { asRecord } from '~/common/objects';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { getModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { getChannel, normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { log } from '~/lib/logger';
import type {
  SidebarFavorite,
  SidebarFavoriteGroup,
  SidebarFavoritesSettings,
} from '~/modules/layout/sidebars/core/sidebarTypes';
import type { FollowedChannel } from '~/types/channel';

export const SidebarFavoritesSettingId = 'sidebar-favorites-data';

const PollIntervalMs = 60_000;
let pendingWrite = Promise.resolve();

export function parseSidebarFavorites(value: unknown): SidebarFavoritesSettings {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return { channels: [], groups: [] };
    }
  }
  const settings = asRecord(value);
  const groupIds = new Set<string>();
  const groups: SidebarFavoriteGroup[] = Array.isArray(settings?.groups)
    ? settings.groups.flatMap((item) => {
        const group = asRecord(item);
        if (typeof group?.id !== 'string' || !group.id || groupIds.has(group.id)) return [];
        const name = typeof group.name === 'string' ? group.name.trim().slice(0, 40) : '';
        if (!name) return [];
        groupIds.add(group.id);
        return [{ id: group.id, name, collapsed: group.collapsed === true }];
      })
    : [];

  const slugs = new Set<string>();
  const channels: SidebarFavorite[] = Array.isArray(settings?.channels)
    ? settings.channels.flatMap((item) => {
        const channel = asRecord(item);
        const slug = normalizeChannelSlug(typeof channel?.slug === 'string' ? channel.slug : '');
        if (!slug || slugs.has(slug)) return [];
        slugs.add(slug);
        return [
          {
            slug,
            username: typeof channel?.username === 'string' && channel.username ? channel.username : slug,
            profilePicture: typeof channel?.profilePicture === 'string' ? channel.profilePicture : '',
            groupId: typeof channel?.groupId === 'string' && groupIds.has(channel.groupId) ? channel.groupId : '',
          },
        ];
      })
    : [];

  return { channels, groups };
}

export function updateSidebarFavorites(update: (settings: SidebarFavoritesSettings) => SidebarFavoritesSettings): void {
  pendingWrite = pendingWrite
    .then(async () => {
      const settings = parseSidebarFavorites(await getModuleSetting(SidebarFavoritesSettingId));
      await setModuleSetting(SidebarFavoritesSettingId, JSON.stringify(update(settings)));
    })
    .catch((error: unknown) => log.warn('Could not save sidebar favorites.', error));
}

export function toggleSidebarFavorite(channel: Omit<SidebarFavorite, 'groupId'>): void {
  const slug = normalizeChannelSlug(channel.slug);
  if (!slug) return;
  updateSidebarFavorites((settings) => ({
    ...settings,
    channels: settings.channels.some((favorite) => favorite.slug === slug)
      ? settings.channels.filter((favorite) => favorite.slug !== slug)
      : [...settings.channels, { ...channel, slug, groupId: '' }],
  }));
}

export function toggleSidebarFavoriteGroup(groupId: string): void {
  updateSidebarFavorites((settings) => ({
    ...settings,
    groups: settings.groups.map((group) => (group.id === groupId ? { ...group, collapsed: !group.collapsed } : group)),
  }));
}

export function moveSidebarFavorite(
  settings: SidebarFavoritesSettings,
  slug: string,
  direction: -1 | 1,
): SidebarFavoritesSettings {
  const channel = settings.channels.find((favorite) => favorite.slug === slug);
  if (!channel) return settings;
  const members = settings.channels.filter((favorite) => favorite.groupId === channel.groupId);
  const neighbor = members[members.indexOf(channel) + direction];
  if (!neighbor) return settings;

  const channels = [...settings.channels];
  const index = channels.indexOf(channel);
  const neighborIndex = channels.indexOf(neighbor);
  channels[index] = neighbor;
  channels[neighborIndex] = channel;
  return { ...settings, channels };
}

export function moveSidebarFavoriteGroup(
  settings: SidebarFavoritesSettings,
  id: string,
  direction: -1 | 1,
): SidebarFavoritesSettings {
  const index = settings.groups.findIndex((group) => group.id === id);
  const neighbor = index + direction;
  if (index < 0 || neighbor < 0 || neighbor >= settings.groups.length) return settings;

  const groups = [...settings.groups];
  [groups[index], groups[neighbor]] = [groups[neighbor], groups[index]];
  return { ...settings, groups };
}

export async function hasSidebarFavorites(): Promise<boolean> {
  const settings = parseSidebarFavorites(await getModuleSetting(SidebarFavoritesSettingId));
  return settings.channels.length > 0 || settings.groups.length > 0;
}

export function subscribeSidebarFavorites(listener: () => void): () => void {
  return subscribeModuleSetting(SidebarFavoritesSettingId, listener);
}

export function useSidebarFavorites(): SidebarFavoritesSettings {
  const value = useModuleSetting(SidebarFavoritesSettingId);
  return useMemo(() => parseSidebarFavorites(value), [value]);
}

export function useFavoriteChannels(
  favorites: readonly SidebarFavorite[],
  followed: readonly FollowedChannel[],
  ready: boolean,
): { channels: Map<string, FollowedChannel>; error: boolean } {
  const followedSlugs = new Set(followed.map((channel) => channel.channelSlug));
  const requestKey = JSON.stringify(ready ? favorites.filter(({ slug }) => !followedSlugs.has(slug)) : []);
  const [result, setResult] = useState({ key: '', channels: new Map<string, FollowedChannel>(), error: false });

  useEffect(() => {
    const missing = JSON.parse(requestKey) as SidebarFavorite[];
    if (!missing.length) return;

    const controller = new AbortController();
    let loading = false;
    let refreshedAt = 0;

    const refresh = async (): Promise<void> => {
      if (loading || controller.signal.aborted || Date.now() - refreshedAt < PollIntervalMs) return;
      loading = true;

      const responses = await Promise.allSettled(
        missing.map(async (favorite): Promise<FollowedChannel> => {
          const channel = await getChannel(favorite.slug, controller.signal);
          const stream = asRecord(channel.livestream);
          const category = Array.isArray(stream?.categories) ? asRecord(stream.categories[0]) : null;
          return {
            channelId: channel.id,
            channelSlug: favorite.slug,
            username: favorite.username,
            profilePicture: favorite.profilePicture,
            categoryName: typeof category?.name === 'string' ? category.name : '',
            sessionTitle: typeof stream?.session_title === 'string' ? stream.session_title : '',
            isLive: Boolean(stream),
            viewerCount: typeof stream?.viewer_count === 'number' ? stream.viewer_count : 0,
            showViewerCount: stream?.show_view_count !== false,
          };
        }),
      );

      loading = false;
      if (controller.signal.aborted) return;
      refreshedAt = Date.now();
      setResult({
        key: requestKey,
        channels: new Map(
          responses.flatMap((response) =>
            response.status === 'fulfilled' ? [[response.value.channelSlug, response.value] as const] : [],
          ),
        ),
        error: responses.some((response) => response.status === 'rejected'),
      });
    };

    const onRefresh = (): void => {
      void refresh();
    };
    void refresh();
    const timer = window.setInterval(onRefresh, PollIntervalMs);
    window.addEventListener('focus', onRefresh);
    return (): void => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', onRefresh);
    };
  }, [requestKey]);

  const channels = useMemo(() => {
    const merged = new Map(result.key === requestKey ? result.channels : []);
    for (const channel of followed) merged.set(channel.channelSlug, channel);
    return merged;
  }, [result, requestKey, followed]);

  return { channels, error: result.key === requestKey && result.error };
}
