import { Component } from 'react';
import type { ReactNode } from 'react';
import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import FolderIcon from '~/assets/Icons/ModuleIcons/FolderIcon';
import { replaceNativeSidebarChildren } from '~/modules/sidebars/sidebar-favorites/nativeSidebar';
import type { NativeSidebar } from '~/modules/sidebars/sidebar-favorites/nativeSidebar';
import { updateSidebarFavorites } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';
import type { SidebarFavoritesSettings, SidebarFavorite } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';
import type { FollowedChannel } from '~/types/channel';
import { NativeFavoriteChannel } from '~/modules/sidebars/sidebar-favorites/components/NativeFavoriteChannel';

export interface SidebarFavoritesView {
  settings: SidebarFavoritesSettings;
  channels: Map<string, FollowedChannel>;
  error: boolean;
}

interface NativeSidebarFavoritesProps {
  sidebar: NativeSidebar;
  initialView: SidebarFavoritesView;
  restoreRowLimit: () => void;
}

export class NativeSidebarFavorites extends Component<
  NativeSidebarFavoritesProps,
  { view: SidebarFavoritesView | null }
> {
  state = { view: this.props.initialView as SidebarFavoritesView | null };

  componentDidMount(): void {
    this.props.restoreRowLimit();
  }

  componentWillUnmount(): void {
    this.props.restoreRowLimit();
  }

  render(): ReactNode {
    const view = this.state.view;
    if (!view) return null;
    const { sidebar } = this.props;
    const rows = (favorites: SidebarFavorite[]): ReactNode =>
      favorites
        .toSorted(
          (first, second) =>
            Number(view.channels.get(second.slug)?.isLive === true) -
            Number(view.channels.get(first.slug)?.isLive === true),
        )
        .map((favorite) => {
          const channel = view.channels.get(favorite.slug);
          return (
            <NativeFavoriteChannel
              key={favorite.slug}
              template={channel && !channel.isLive ? (sidebar.offlineChannel ?? sidebar.channel) : sidebar.channel}
              slug={favorite.slug}
              username={channel?.username ?? favorite.username}
              profilePicture={channel?.profilePicture || favorite.profilePicture}
              categoryName={channel?.categoryName ?? ''}
              title={channel?.sessionTitle ?? ''}
              viewerCount={channel?.isLive ? channel.viewerCount : undefined}
              showViewCount={channel?.showViewerCount !== false}
              status={channel ? undefined : view.error ? 'Status unavailable' : 'Loading status…'}
              sectionName="zenx-favorites"
              gaEvent={channel && !channel.isLive ? 'click_sidebar_offline_channel' : undefined}
            />
          );
        });
    return [
      replaceNativeSidebarChildren(
        { ...sidebar.heading, key: 'favorites', props: { ...sidebar.heading.props, Icon: PinIcon } },
        'Favorites',
      ),
      rows(view.settings.channels.filter((channel) => !channel.groupId)),
      ...view.settings.groups.map((group) => (
        <div key={group.id} className={`zenx-sidebar-favorite-group${group.collapsed ? ' collapsed' : ''}`}>
          {replaceNativeSidebarChildren(
            { ...sidebar.heading, props: { ...sidebar.heading.props, Icon: FolderIcon } },
            <button
              className="zenx-sidebar-favorite-group-heading"
              aria-expanded={!group.collapsed}
              onClick={() =>
                updateSidebarFavorites((settings) => ({
                  ...settings,
                  groups: settings.groups.map((item) =>
                    item.id === group.id ? { ...item, collapsed: !item.collapsed } : item,
                  ),
                }))
              }
            >
              <FolderIcon className="zenx-sidebar-favorite-folder" aria-hidden="true" />
              <span>{group.name}</span>
              <ChevronDownIcon className="zenx-sidebar-favorite-chevron" aria-hidden="true" />
            </button>,
          )}
          <div className="zenx-sidebar-favorite-group-channels">
            {rows(view.settings.channels.filter((channel) => channel.groupId === group.id))}
          </div>
        </div>
      )),
    ];
  }
}
