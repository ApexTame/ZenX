import type { ReactFiber } from '~/composables/UseReactHook';
import type { FollowedChannel } from '~/types/channel';

export type SidebarTab = 'online' | 'offline';
export type SidebarFeature = 'tabs' | 'sort' | 'favorites' | 'search' | 'expand';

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

export interface SidebarFavoritesView {
  settings: SidebarFavoritesSettings;
  channels: ReadonlyMap<string, FollowedChannel>;
  error: boolean;
}

export interface SidebarRowHost {
  id: number;
  element: HTMLElement;
  name: HTMLElement | null;
  channel: FollowedChannel;
  section: string;
  fiber: ReactFiber;
}
