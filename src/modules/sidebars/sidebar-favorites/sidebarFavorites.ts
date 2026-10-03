import { asRecord } from '~/common/objects';
import { getModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { log } from '~/lib/logger';

export const SidebarFavoritesSettingId = 'sidebar-favorites-data';
let pendingWrite = Promise.resolve();

export interface SidebarFavorite {
  slug: string;
  username: string;
  profilePicture: string;
  groupId: string;
}

export interface SidebarFavoriteGroup {
  id: string;
  name: string;
  collapsed: boolean;
}

export interface SidebarFavoritesSettings {
  channels: SidebarFavorite[];
  groups: SidebarFavoriteGroup[];
}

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
  const groups = Array.isArray(settings?.groups)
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
  const channels = Array.isArray(settings?.channels)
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
