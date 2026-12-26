import { useEffect, useMemo, useState } from 'react';
import { asRecord } from '~/common/objects';
import { useModuleSetting } from '~/composables/useModuleSetting';
import { getModuleSetting, subscribeModuleSetting, updateModuleSetting } from '~/db/moduleSettings';
import { withTimeoutSignal } from '~/lib/http';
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
const RequestTimeoutMs = 10_000;
let pendingWrite: Promise<string> | undefined;

class FavoriteEditError extends Error {}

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

export function updateSidebarFavorites(
  update: (settings: SidebarFavoritesSettings) => SidebarFavoritesSettings,
): Promise<string> {
  const write = (pendingWrite ?? Promise.resolve())
    .then(() =>
      updateModuleSetting(SidebarFavoritesSettingId, (value) => {
        const source = asRecord(typeof value === 'string' ? JSON.parse(value) : value);
        const settings = parseSidebarFavorites(source);
        // A tolerant read can omit damaged records. Never save that partial view over a backup.
        if (value !== undefined) {
          const { channels, groups } = source ?? {};
          if (
            (channels === undefined && groups === undefined) ||
            (channels !== undefined && (!Array.isArray(channels) || channels.length !== settings.channels.length)) ||
            (groups !== undefined && (!Array.isArray(groups) || groups.length !== settings.groups.length))
          ) {
            throw new FavoriteEditError('Could not read all saved favorites. No changes were saved.');
          }
        }
        return JSON.stringify({ ...source, ...update(settings) });
      }),
    )
    .then(() => '')
    .catch((error: unknown) => {
      if (error instanceof FavoriteEditError) return error.message;
      log.warn('Could not save sidebar favorites.', error);
      return 'Could not save favorites. Try again.';
    });
  pendingWrite = write;
  write.then(() => {
    if (pendingWrite === write) pendingWrite = undefined;
  });
  return write;
}

// Clicking Done can blur a group name and queue a rename in the same interaction.
export async function finishSidebarFavoriteEdits(): Promise<boolean> {
  while (pendingWrite) {
    if (await pendingWrite) return false;
  }
  return true;
}

export function saveSidebarFavoriteGroup(name: string, groupId?: string): Promise<string> {
  const label = name.trim();
  const id = groupId ?? crypto.randomUUID();
  return updateSidebarFavorites((current) => {
    const normalized = label.toLowerCase();
    if (!normalized) throw new FavoriteEditError('Enter a group name.');
    if (
      normalized === 'favorites' ||
      current.groups.some((group) => group.id !== groupId && group.name.toLowerCase() === normalized)
    ) {
      throw new FavoriteEditError('This group already exists.');
    }
    if (groupId && !current.groups.some((group) => group.id === groupId)) {
      throw new FavoriteEditError('This group no longer exists.');
    }
    return {
      ...current,
      groups: groupId
        ? current.groups.map((group) => (group.id === groupId ? { ...group, name: label } : group))
        : [...current.groups, { id, name: label, collapsed: false }],
    };
  });
}

export function toggleSidebarFavorite(channel: Omit<SidebarFavorite, 'groupId'>): Promise<string> {
  const slug = normalizeChannelSlug(channel.slug);
  if (!slug) return Promise.resolve('Invalid channel.');
  return updateSidebarFavorites((settings) => ({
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
    let startedAt: number | undefined;

    const refresh = async (): Promise<void> => {
      const now = Date.now();
      if (loading || controller.signal.aborted || (startedAt !== undefined && now - startedAt < PollIntervalMs)) return;
      loading = true;
      startedAt = now;
      const signal = withTimeoutSignal(RequestTimeoutMs, controller.signal);

      const responses = await Promise.allSettled(
        missing.map(async (favorite): Promise<FollowedChannel> => {
          const channel = await getChannel(favorite.slug, signal);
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
      refresh();
    };
    refresh();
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
