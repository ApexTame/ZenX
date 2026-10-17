import { Component } from 'react';
import type { ReactNode } from 'react';
import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import FolderIcon from '~/assets/Icons/ModuleIcons/FolderIcon';
import { replaceNativeSidebarChildren } from '~/modules/sidebars/nativeSidebar';
import type { NativeSidebar } from '~/modules/sidebars/nativeSidebar';
import { updateSidebarFavorites } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';
import type { SidebarFavoritesSettings } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';
import type { FollowedChannel } from '~/types/channel';
import { NativeFavoriteChannels } from '~/modules/sidebars/sidebar-favorites/components/NativeFavoriteChannels';
import { filterPinnedFollowing } from '~/modules/sidebars/sidebar-favorites/nativeFavoriteChannels';

export interface SidebarFavoritesView {
  settings: SidebarFavoritesSettings;
  channels: Map<string, FollowedChannel>;
  error: boolean;
}

interface NativeSidebarFavoritesProps {
  sidebar: NativeSidebar;
  initialView: SidebarFavoritesView | null;
  nativeChannels?: FollowedChannel[];
  restoreRowLimit: () => void;
  children: ReactNode;
}

export class NativeSidebarFavorites extends Component<
  NativeSidebarFavoritesProps,
  { view: SidebarFavoritesView | null }
> {
  state = { view: this.props.initialView as SidebarFavoritesView | null };
  private loadingChildren = this.props.children;

  componentDidMount(): void {
    this.props.restoreRowLimit();
  }

  componentWillUnmount(): void {
    this.props.restoreRowLimit();
  }

  render(): ReactNode {
    const view = this.state.view;
    if (!view) return this.loadingChildren;
    const { sidebar } = this.props;
    const channels = new Map(view.channels);
    this.props.nativeChannels?.forEach((channel) => channels.set(channel.channelSlug.toLowerCase(), channel));
    if (!view.error && view.settings.channels.some(({ slug }) => !channels.has(slug))) return this.loadingChildren;
    const pinned = new Set(view.settings.channels.map(({ slug }) => slug));
    const following = filterPinnedFollowing(this.props.children, pinned, channels);
    return [
      pinned.size > 0
        ? replaceNativeSidebarChildren(
            { ...sidebar.heading, key: 'favorites', props: { ...sidebar.heading.props, Icon: PinIcon } },
            `Pinned (${pinned.size})`,
          )
        : null,
      <NativeFavoriteChannels
        key="favorite-channels"
        favorites={view.settings.channels.filter((channel) => !channel.groupId)}
        channels={channels}
        sidebar={sidebar}
        error={view.error}
      />,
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
            <NativeFavoriteChannels
              favorites={view.settings.channels.filter((channel) => channel.groupId === group.id)}
              channels={channels}
              sidebar={sidebar}
              error={view.error}
            />
          </div>
        </div>
      )),
      following,
    ];
  }
}
