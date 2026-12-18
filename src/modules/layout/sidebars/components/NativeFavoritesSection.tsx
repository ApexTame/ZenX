import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import FolderIcon from '~/assets/Icons/ModuleIcons/FolderIcon';
import { renderNativeSidebarHeading, replaceNativeSidebarChildren } from '~/modules/layout/sidebars/core/kickSidebar';
import type { NativeSidebarElement, NativeSidebarRows } from '~/modules/layout/sidebars/core/kickSidebar';
import { NativeChannelRow } from '~/modules/layout/sidebars/components/NativeChannelRow';
import type { SidebarFavorite, SidebarFavoritesView } from '~/modules/layout/sidebars/core/sidebarTypes';
import type { FollowedChannel } from '~/types/channel';

interface NativeFavoritesSectionProps {
  heading: NativeSidebarElement;
  body: NativeSidebarElement | null;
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

export function NativeFavoritesSection({ heading, body, templates, view, onToggleGroup }: NativeFavoritesSectionProps) {
  const { channels, error, settings } = view;
  const byGroup = new Map<string, SidebarFavorite[]>();
  for (const favorite of settings.channels) {
    const list = byGroup.get(favorite.groupId);
    if (list) list.push(favorite);
    else byGroup.set(favorite.groupId, [favorite]);
  }
  const ungrouped = byGroup.get('') ?? [];
  const ungroupedRows = renderFavoriteRows(ungrouped, channels, templates, error);

  if (settings.channels.length === 0 && settings.groups.length === 0) return null;

  return (
    <div className="zenx-sidebar-favorites">
      {settings.channels.length > 0
        ? renderNativeSidebarHeading(heading, PinIcon, `Pinned (${settings.channels.length})`, 'favorites')
        : null}
      {ungroupedRows.length > 0
        ? body
          ? replaceNativeSidebarChildren({ ...body, key: 'favorites-ungrouped' }, ungroupedRows)
          : ungroupedRows
        : null}
      {settings.groups.map((group) => (
        <div key={group.id} className="zenx-sidebar-fav-group" data-collapsed={group.collapsed || undefined}>
          {renderNativeSidebarHeading(
            heading,
            FolderIcon,
            <button
              type="button"
              className="zenx-sidebar-fav-heading"
              aria-expanded={!group.collapsed}
              onClick={() => onToggleGroup(group.id)}
            >
              <FolderIcon aria-hidden="true" />
              <span>{group.name}</span>
              <ChevronDownIcon className="zenx-sidebar-fav-chevron" aria-hidden="true" />
            </button>,
          )}
          <div className="zenx-sidebar-fav-list">
            {renderFavoriteRows(byGroup.get(group.id) ?? [], channels, templates, error)}
          </div>
        </div>
      ))}
    </div>
  );
}
