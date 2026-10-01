import { memo } from 'react';
import OfflineIcon from '~/assets/Icons/Kick/OfflineIcon';
import type { FollowedChannel } from '~/types/channel';
import { SidebarLastLive } from '~/modules/sidebar-last-live/SidebarLastLive';

interface SidebarFollowingChannelProps {
  channel: FollowedChannel;
}

const compactViewerCountFormatter = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});
const viewerCountFormatter = new Intl.NumberFormat();

function formatCompactViewerCount(viewerCount: number): string {
  return compactViewerCountFormatter.format(viewerCount);
}

function SidebarFollowingChannelComponent({ channel }: SidebarFollowingChannelProps): React.JSX.Element {
  return (
    <a
      className={channel.isLive ? 'zenx-sidebar-following-channel' : 'zenx-sidebar-following-channel offline'}
      href={`/${channel.channelSlug}`}
    >
      <span className="zenx-sidebar-following-avatar">
        {channel.profilePicture ? (
          <img src={channel.profilePicture} alt="" draggable={false} />
        ) : (
          channel.username.slice(0, 1).toLocaleUpperCase()
        )}
      </span>
      <span className="zenx-sidebar-following-content">
        <span className="zenx-sidebar-following-info">
          <span>{channel.username}</span>
          {channel.isLive && (channel.categoryName || channel.sessionTitle) ? (
            <small>{channel.categoryName || channel.sessionTitle}</small>
          ) : null}
          {!channel.isLive ? <SidebarLastLive channelSlug={channel.channelSlug} /> : null}
        </span>
        {channel.isLive ? (
          <span className="zenx-sidebar-following-viewers">
            <span />
            {channel.showViewerCount ? (
              <span title={viewerCountFormatter.format(channel.viewerCount)}>
                {formatCompactViewerCount(channel.viewerCount)}
              </span>
            ) : null}
          </span>
        ) : (
          <span className="zenx-sidebar-following-offline">
            <OfflineIcon />
          </span>
        )}
      </span>
    </a>
  );
}

export const SidebarFollowingChannel = memo(SidebarFollowingChannelComponent);
