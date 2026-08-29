import { useMemo } from 'react';
import { matchesFollowedChannel } from '~/modules/sidebar-following-tools/followedChannelSearch';
import { SidebarFollowingChannel } from '~/modules/sidebar-following-tools/SidebarFollowingChannel';
import type { FollowedChannel } from '~/types/channel';

interface SidebarFollowingResultsProps {
  channels: FollowedChannel[];
  hasError: boolean;
  isLoading: boolean;
  query: string;
}

export function SidebarFollowingResults({
  channels,
  hasError,
  isLoading,
  query,
}: SidebarFollowingResultsProps): React.JSX.Element | null {
  const matches = useMemo(
    () => channels.filter((channel) => matchesFollowedChannel(channel.username, channel.channelSlug, query)),
    [channels, query],
  );

  if (!query) return null;
  if (isLoading) return <span className="zenx-sidebar-following-status">Loading followed channels...</span>;
  if (hasError) return <span className="zenx-sidebar-following-status">Could not load followed channels.</span>;

  if (!matches.length) return <span className="zenx-sidebar-following-status">No followed channels found.</span>;

  return (
    <div className="zenx-sidebar-following-results">
      {matches.map((channel) => (
        <SidebarFollowingChannel key={channel.channelSlug} channel={channel} />
      ))}
    </div>
  );
}
