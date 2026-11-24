import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import FolderIcon from '~/assets/Icons/ModuleIcons/FolderIcon';
import { replaceNativeSidebarChildren } from '~/modules/layout/sidebars/core/kickSidebar';
import type { NativeSidebarElement, NativeSidebarRows } from '~/modules/layout/sidebars/core/kickSidebar';
import { NativeChannelRow } from '~/modules/layout/sidebars/components/NativeChannelRow';
import type { SidebarFavorite, SidebarFavoritesView } from '~/modules/layout/sidebars/core/sidebarTypes';
import type { FollowedChannel } from '~/types/channel';

interface NativeFavoritesSectionProps {
  heading: NativeSidebarElement;
  templates: NativeSidebarRows;
  view: SidebarFavoritesView;
  onToggleGroup: (groupId: string) => void;
}

function renderFavoriteRows(
  favorites: readonly SidebarFavorite[],
  channels: ReadonlyMap<string, FollowedChannel>,
  templates: NativeSidebarRows,
  error: boolean,
): React.JSX.Element[] {
  return favorites
    .toSorted(
      (first, second) =>
        Number(channels.get(second.slug)?.isLive === true) - Number(channels.get(first.slug)?.isLive === true),
    )
    .map((favorite) => {
      const channel = channels.get(favorite.slug);
      return (
        <NativeChannelRow
          key={favorite.slug}
          templates={templates}
          sectionName="zenx-favorites"
          status={channel ? undefined : error ? 'Status unavailable' : 'Loading status…'}
          channel={
            channel ?? {
              channelSlug: favorite.slug,
              username: favorite.username,
              profilePicture: favorite.profilePicture,
              categoryName: '',
              sessionTitle: '',
              isLive: false,
              viewerCount: 0,
              showViewerCount: false,
            }
          }
        />
      );
    });
}

export function NativeFavoritesSection({ heading, templates, view, onToggleGroup }: NativeFavoritesSectionProps) {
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
    ...renderFavoriteRows(ungrouped, channels, templates, error),
    ...settings.groups.map((group) => (
      <div key={group.id} className="zenx-sidebar-favorite-group" data-collapsed={group.collapsed || undefined}>
        {replaceNativeSidebarChildren(
          { ...heading, props: { ...heading.props, Icon: FolderIcon } },
          <button
            type="button"
            className="zenx-sidebar-favorite-group-heading"
            aria-expanded={!group.collapsed}
            onClick={() => onToggleGroup(group.id)}
          >
            <FolderIcon aria-hidden="true" />
            <span>{group.name}</span>
            <ChevronDownIcon className="zenx-sidebar-favorite-chevron" aria-hidden="true" />
          </button>,
        )}
        <div className="zenx-sidebar-favorite-group-channels">
          {renderFavoriteRows(byGroup.get(group.id) ?? [], channels, templates, error)}
        </div>
      </div>
    )),
  ];
}
