import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import FolderIcon from '~/assets/Icons/ModuleIcons/FolderIcon';
import { replaceNativeSidebarChildren } from '~/modules/layout/sidebars/nativeSidebar';
import type { NativeSidebarElement, NativeSidebarRows } from '~/modules/layout/sidebars/nativeSidebar';
import { updateSidebarFavorites } from '~/modules/layout/sidebars/sidebar-favorites/sidebarFavorites';
import type {
  SidebarFavorite,
  SidebarFavoritesSettings,
} from '~/modules/layout/sidebars/sidebar-favorites/sidebarFavorites';
import type { FollowedChannel } from '~/types/channel';
import { NativeFavoriteChannels } from '~/modules/layout/sidebars/sidebar-favorites/components/NativeFavoriteChannels';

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

function toggleGroupCollapsed(groupId: string): void {
  updateSidebarFavorites((settings) => ({
    ...settings,
    groups: settings.groups.map((item) => (item.id === groupId ? { ...item, collapsed: !item.collapsed } : item)),
  }));
}

export function NativeSidebarFavorites({ heading, templates, view }: NativeSidebarFavoritesProps) {
  const { channels, error, settings } = view;
  const byGroup = new Map<string, SidebarFavorite[]>();
  for (const favorite of settings.channels) {
    const list = byGroup.get(favorite.groupId);
    if (list) list.push(favorite);
    else byGroup.set(favorite.groupId, [favorite]);
  }
  const ungrouped = byGroup.get('') ?? [];

  return [
    settings.channels.length > 0
      ? replaceNativeSidebarChildren(
          { ...heading, key: 'favorites', props: { ...heading.props, Icon: PinIcon } },
          `Pinned (${settings.channels.length})`,
        )
      : null,
    <NativeFavoriteChannels
      key="favorite-channels"
      favorites={ungrouped}
      channels={channels}
      templates={templates}
      error={error}
    />,
    ...settings.groups.map((group) => (
      <div key={group.id} className={`zenx-sidebar-favorite-group${group.collapsed ? ' collapsed' : ''}`}>
        {replaceNativeSidebarChildren(
          { ...heading, props: { ...heading.props, Icon: FolderIcon } },
          <button
            className="zenx-sidebar-favorite-group-heading"
            aria-expanded={!group.collapsed}
            onClick={() => toggleGroupCollapsed(group.id)}
          >
            <FolderIcon className="zenx-sidebar-favorite-folder" aria-hidden="true" />
            <span>{group.name}</span>
            <ChevronDownIcon className="zenx-sidebar-favorite-chevron" aria-hidden="true" />
          </button>,
        )}
        <div className="zenx-sidebar-favorite-group-channels">
          <NativeFavoriteChannels
            favorites={byGroup.get(group.id) ?? []}
            channels={channels}
            templates={templates}
            error={error}
          />
        </div>
      </div>
    )),
  ];
}
