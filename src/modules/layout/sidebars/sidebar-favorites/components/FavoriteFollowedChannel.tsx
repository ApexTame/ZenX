import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import OfflineIcon from '~/assets/Icons/Kick/OfflineIcon';
import { toggleSidebarFavorite } from '~/modules/layout/sidebars/sidebar-favorites/sidebarFavorites';
import { FavoriteChannelIdentity } from '~/modules/layout/sidebars/sidebar-favorites/components/FavoriteChannelIdentity';
import { FavoriteLastLive } from '~/modules/layout/sidebars/sidebar-favorites/components/FavoriteLastLive';
import type { FollowedChannel } from '~/types/channel';

const viewerCountFormatter = new Intl.NumberFormat();

export function FavoriteFollowedChannel({ channel }: { channel: FollowedChannel }): React.JSX.Element {
  return (
    <div className="zenx-favorite-editor-channel">
      <FavoriteChannelIdentity username={channel.username} profilePicture={channel.profilePicture}>
        {channel.isLive ? (
          <span className="zenx-favorite-channel-description" title={channel.sessionTitle}>
            {channel.categoryName}
          </span>
        ) : (
          <FavoriteLastLive channelSlug={channel.channelSlug.toLowerCase()} />
        )}
      </FavoriteChannelIdentity>
      <span className="zenx-favorite-channel-status" data-live={channel.isLive || undefined}>
        {channel.isLive ? (
          <>
            <span className="zenx-favorite-live-dot" />
            <span
              title={
                channel.showViewerCount ? `${viewerCountFormatter.format(channel.viewerCount)} viewers` : undefined
              }
            >
              {channel.showViewerCount ? viewerCountFormatter.format(channel.viewerCount) : 'Live'}
            </span>
          </>
        ) : (
          <>
            <OfflineIcon aria-hidden="true" />
            <span>Offline</span>
          </>
        )}
      </span>
      <button
        aria-label={`Pin ${channel.username}`}
        title={`Pin ${channel.username}`}
        onClick={() =>
          toggleSidebarFavorite({
            slug: channel.channelSlug,
            username: channel.username,
            profilePicture: channel.profilePicture,
          })
        }
      >
        <PinIcon aria-hidden="true" />
      </button>
    </div>
  );
}
