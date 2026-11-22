import type { NativeSidebarRows } from '~/modules/layout/sidebars/nativeSidebar';
import type { SidebarFavorite } from '~/modules/layout/sidebars/sidebar-favorites/sidebarFavorites';
import type { FollowedChannel } from '~/types/channel';
import { NativeSidebarChannelRow } from '~/modules/layout/sidebars/components/NativeSidebarChannelRow';

interface NativeFavoriteChannelsProps {
  favorites: SidebarFavorite[];
  channels: Map<string, FollowedChannel>;
  templates: NativeSidebarRows;
  error: boolean;
}

export function NativeFavoriteChannels({ favorites, channels, templates, error }: NativeFavoriteChannelsProps) {
  return favorites
    .toSorted(
      (first, second) =>
        Number(channels.get(second.slug)?.isLive === true) - Number(channels.get(first.slug)?.isLive === true),
    )
    .map((favorite) => {
      const channel = channels.get(favorite.slug);
      return (
        <NativeSidebarChannelRow
          key={favorite.slug}
          templates={templates}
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
          status={channel ? undefined : error ? 'Status unavailable' : 'Loading status…'}
          sectionName="zenx-favorites"
        />
      );
    });
}
