import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import FolderIcon from '~/assets/Icons/ModuleIcons/FolderIcon';
import { replaceNativeSidebarChildren } from '~/modules/sidebars/nativeSidebar';
import type { NativeSidebarElement, NativeSidebarRows } from '~/modules/sidebars/nativeSidebar';
import { updateSidebarFavorites } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';
import type { SidebarFavoritesSettings } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';
import type { FollowedChannel } from '~/types/channel';
import { NativeFavoriteChannels } from '~/modules/sidebars/sidebar-favorites/components/NativeFavoriteChannels';

export interface SidebarFavoritesView {
  settings: SidebarFavoritesSettings;
  channels: Map<string, FollowedChannel>;
  error: boolean;
}

interface NativeSidebarFavoritesProps {
  heading: NativeSidebarElement;
  templates: NativeSidebarRows;
  view: SidebarFavoritesView;
}

export function NativeSidebarFavorites({ heading, templates, view }: NativeSidebarFavoritesProps) {
  const { channels } = view;
  const pinned = new Set(view.settings.channels.map(({ slug }) => slug));
  return [
    pinned.size > 0
      ? replaceNativeSidebarChildren(
          { ...heading, key: 'favorites', props: { ...heading.props, Icon: PinIcon } },
          `Pinned (${pinned.size})`,
        )
      : null,
    <NativeFavoriteChannels
      key="favorite-channels"
      favorites={view.settings.channels.filter((channel) => !channel.groupId)}
      channels={channels}
      templates={templates}
      error={view.error}
    />,
    ...view.settings.groups.map((group) => (
      <div key={group.id} className={`zenx-sidebar-favorite-group${group.collapsed ? ' collapsed' : ''}`}>
        {replaceNativeSidebarChildren(
          { ...heading, props: { ...heading.props, Icon: FolderIcon } },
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
            templates={templates}
            error={view.error}
          />
        </div>
      </div>
    )),
  ];
}
