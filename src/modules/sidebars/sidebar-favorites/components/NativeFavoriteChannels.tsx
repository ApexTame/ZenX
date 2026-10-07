import type { NativeSidebar } from '~/modules/sidebars/nativeSidebar';
import type { SidebarFavorite } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';
import type { FollowedChannel } from '~/types/channel';
import { NativeFavoriteChannel } from '~/modules/sidebars/sidebar-favorites/components/NativeFavoriteChannel';

interface NativeFavoriteChannelsProps {
  favorites: SidebarFavorite[];
  channels: Map<string, FollowedChannel>;
  sidebar: NativeSidebar;
  error: boolean;
}

export function NativeFavoriteChannels({ favorites, channels, sidebar, error }: NativeFavoriteChannelsProps) {
  return favorites
    .toSorted(
      (first, second) =>
        Number(channels.get(second.slug)?.isLive === true) - Number(channels.get(first.slug)?.isLive === true),
    )
    .map((favorite) => {
      const channel = channels.get(favorite.slug);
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
          status={channel ? undefined : error ? 'Status unavailable' : 'Loading status…'}
          sectionName="zenx-favorites"
          gaEvent={channel && !channel.isLive ? 'click_sidebar_offline_channel' : undefined}
        />
      );
    });
}
