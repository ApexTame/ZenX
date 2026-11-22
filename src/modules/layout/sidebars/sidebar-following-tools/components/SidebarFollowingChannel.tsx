import type { ReactNode } from 'react';
import OfflineIcon from '~/assets/Icons/Kick/OfflineIcon';
import type { FollowedChannel } from '~/types/channel';
import { SidebarLastLive } from '~/modules/layout/sidebars/sidebar-last-live/components/SidebarLastLive';

interface SidebarFollowingChannelProps {
  channel: FollowedChannel;
  pin: ReactNode;
}

const compactViewerCountFormatter = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});
const viewerCountFormatter = new Intl.NumberFormat();

export function SidebarFollowingChannel({ channel, pin }: SidebarFollowingChannelProps): React.JSX.Element {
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
          <span className={pin ? 'zenx-sidebar-pinnable-name' : undefined}>
            {channel.username}
            {pin}
          </span>
          {channel.isLive && (channel.categoryName || channel.sessionTitle) ? (
            <span className="zenx-sidebar-following-category">{channel.categoryName || channel.sessionTitle}</span>
          ) : null}
          {!channel.isLive ? <SidebarLastLive channelSlug={channel.channelSlug} /> : null}
        </span>
        {channel.isLive ? (
          <span className="zenx-sidebar-following-viewers">
            <span />
            {channel.showViewerCount ? (
              <span title={viewerCountFormatter.format(channel.viewerCount)}>
                {compactViewerCountFormatter.format(channel.viewerCount)}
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
