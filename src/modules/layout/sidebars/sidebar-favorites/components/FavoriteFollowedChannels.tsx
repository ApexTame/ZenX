import { useEffect, useState } from 'react';
import { useFollowedChannels } from '~/composables/useFollowedChannels';
import type { SidebarFavoritesSettings } from '~/modules/layout/sidebars/sidebar-favorites/sidebarFavorites';
import { FavoriteFollowedChannel } from '~/modules/layout/sidebars/sidebar-favorites/components/FavoriteFollowedChannel';
import { matchesFollowedChannel } from '~/modules/layout/sidebars/sidebar-following-tools/followedChannelSearch';

export function FavoriteFollowedChannels({ settings }: { settings: SidebarFavoritesSettings }): React.JSX.Element {
  const { channels, hasError, isLoading, loadChannels } = useFollowedChannels();
  const [query, setQuery] = useState('');
  const pinned = new Set(settings.channels.map((channel) => channel.slug));
  const available = channels.filter((channel) => !pinned.has(channel.channelSlug.toLowerCase()));
  const matches = available
    .filter((channel) => matchesFollowedChannel(channel.username, channel.channelSlug, query))
    .toSorted((first, second) => Number(second.isLive) - Number(first.isLive));

  useEffect(loadChannels, [loadChannels]);

  return (
    <div className="zenx-favorite-editor-following">
      <span className="zenx-favorite-editor-label">Following</span>
      <input
        aria-label="Find a followed channel to pin"
        placeholder="Search followed channels"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      {isLoading ? (
        <span className="zenx-favorite-editor-status">Loading followed channels…</span>
      ) : hasError ? (
        <div className="zenx-favorite-editor-add">
          <span className="zenx-favorite-editor-error">Could not load followed channels.</span>
          <button className="zenx-settings-editor-button" onClick={loadChannels}>
            Try again
          </button>
        </div>
      ) : matches.length ? (
        <div className="zenx-favorite-editor-followed-list">
          {matches.map((channel) => (
            <FavoriteFollowedChannel key={channel.channelSlug} channel={channel} />
          ))}
        </div>
      ) : (
        <span className="zenx-favorite-editor-status">
          {query.trim()
            ? 'No followed channels match.'
            : channels.length
              ? 'All followed channels are pinned.'
              : 'No followed channels yet.'}
        </span>
      )}
    </div>
  );
}
