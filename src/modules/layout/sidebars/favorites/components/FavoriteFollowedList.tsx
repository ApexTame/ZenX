import { useCallback, useEffect, useState } from 'react';
import PinIcon from '~/assets/Icons/ActionIcons/PinIcon';
import OfflineIcon from '~/assets/Icons/Kick/OfflineIcon';
import { useFollowedChannels } from '~/composables/useFollowedChannels';
import { matchesFollowedChannel } from '~/modules/layout/sidebars/core/sidebarChannels';
import type { SidebarFavoritesSettings } from '~/modules/layout/sidebars/core/sidebarTypes';
import { FavoriteChannelIdentity } from '~/modules/layout/sidebars/favorites/components/FavoriteGroupSection';
import { toggleSidebarFavorite } from '~/modules/layout/sidebars/favorites/favoritesStore';
import { LastLiveLabel } from '~/modules/layout/sidebars/last-live/components/LastLiveLabel';
import { useLastLiveTime } from '~/modules/layout/sidebars/last-live/lastLiveStore';
import type { FollowedChannel } from '~/types/channel';

const viewerCountFormatter = new Intl.NumberFormat();

function LazyLastLive({ channelSlug }: { channelSlug: string }): React.JSX.Element {
  const [visible, setVisible] = useState(false);
  const timestamp = useLastLiveTime(visible ? channelSlug : undefined);
  const ref = useCallback((element: HTMLSpanElement | null) => {
    if (!element) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      setVisible(true);
      observer.disconnect();
    });
    observer.observe(element);
    return (): void => observer.disconnect();
  }, []);

  return (
    <span className="zenx-favorites-desc" ref={ref}>
      <LastLiveLabel timestamp={timestamp} />
    </span>
  );
}

function FollowedChannelRow({
  channel,
  onPinResult,
}: {
  channel: FollowedChannel;
  onPinResult: (error: string) => void;
}): React.JSX.Element {
  return (
    <div className="zenx-favorites-channel">
      <FavoriteChannelIdentity username={channel.username} profilePicture={channel.profilePicture}>
        {channel.isLive ? (
          <span className="zenx-favorites-desc" title={channel.sessionTitle}>
            {channel.categoryName}
          </span>
        ) : (
          <LazyLastLive channelSlug={channel.channelSlug.toLowerCase()} />
        )}
      </FavoriteChannelIdentity>
      <span className="zenx-favorites-state" data-live={channel.isLive || undefined}>
        {channel.isLive ? (
          <>
            <span className="zenx-favorites-live" />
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
        type="button"
        aria-label={`Pin ${channel.username}`}
        title={`Pin ${channel.username}`}
        onClick={() =>
          toggleSidebarFavorite({
            slug: channel.channelSlug,
            username: channel.username,
            profilePicture: channel.profilePicture,
          }).then(onPinResult)
        }
      >
        <PinIcon aria-hidden="true" />
      </button>
    </div>
  );
}

export function FavoriteFollowedList({ settings }: { settings: SidebarFavoritesSettings }): React.JSX.Element {
  const { channels, hasError, isLoading, loadChannels } = useFollowedChannels();
  const [query, setQuery] = useState('');
  const [pinError, setPinError] = useState('');
  const pinned = new Set(settings.channels.map((channel) => channel.slug));
  const matches = channels
    .filter((channel) => !pinned.has(channel.channelSlug.toLowerCase()))
    .filter((channel) => matchesFollowedChannel(channel.username, channel.channelSlug, query))
    .toSorted((first, second) => Number(second.isLive) - Number(first.isLive));

  useEffect(loadChannels, [loadChannels]);

  return (
    <div className="zenx-favorites-following">
      <span className="zenx-favorites-label">Following</span>
      <input
        aria-label="Find a followed channel to pin"
        placeholder="Search followed channels"
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      {pinError ? (
        <span className="zenx-favorites-error" role="alert">
          {pinError}
        </span>
      ) : null}
      {isLoading ? (
        <span className="zenx-favorites-status">Loading followed channels…</span>
      ) : hasError ? (
        <div className="zenx-favorites-add">
          <span className="zenx-favorites-error">Could not load followed channels.</span>
          <button type="button" className="zenx-editor-button" onClick={loadChannels}>
            Try again
          </button>
        </div>
      ) : matches.length ? (
        <div className="zenx-favorites-followed">
          {matches.map((channel) => (
            <FollowedChannelRow key={channel.channelSlug} channel={channel} onPinResult={setPinError} />
          ))}
        </div>
      ) : (
        <span className="zenx-favorites-status">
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
