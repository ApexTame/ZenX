import { useModuleSetting } from '~/composables/useModuleSetting';
import { useSidebarFavorites } from '~/modules/layout/sidebars/sidebar-favorites/useSidebarFavorites';
import { SidebarPin } from '~/modules/layout/sidebars/sidebar-favorites/components/SidebarPin';
import { matchesFollowedChannel } from '~/modules/layout/sidebars/sidebar-following-tools/followedChannelSearch';
import { SidebarFollowingChannel } from '~/modules/layout/sidebars/sidebar-following-tools/components/SidebarFollowingChannel';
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
  const favoritesEnabled = useModuleSetting('sidebar-favorites') === true;
  const favorites = useSidebarFavorites();

  if (!query) return null;
  if (isLoading) return <span className="zenx-sidebar-following-status">Loading followed channels...</span>;
  if (hasError) return <span className="zenx-sidebar-following-status">Could not load followed channels.</span>;

  const pinned = new Set(favorites.channels.map(({ slug }) => slug));
  const matches = channels.filter(
    (channel) =>
      (!favoritesEnabled || !pinned.has(channel.channelSlug.toLowerCase())) &&
      matchesFollowedChannel(channel.username, channel.channelSlug, query),
  );

  if (!matches.length) return <span className="zenx-sidebar-following-status">No followed channels found.</span>;

  return (
    <div className="zenx-sidebar-following-results">
      {matches.map((channel) => (
        <SidebarFollowingChannel
          key={channel.channelSlug}
          channel={channel}
          pin={
            favoritesEnabled ? (
              <SidebarPin
                pinned={false}
                live={channel.isLive}
                channel={{
                  slug: channel.channelSlug,
                  username: channel.username,
                  profilePicture: channel.profilePicture,
                }}
              />
            ) : null
          }
        />
      ))}
    </div>
  );
}
