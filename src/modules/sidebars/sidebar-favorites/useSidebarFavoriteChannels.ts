import { useEffect, useState } from 'react';
import { asRecord } from '~/common/objects';
import { getChannel, getFollowedChannels } from '~/lib/Kick/getChannel';
import type { FollowedChannel } from '~/types/channel';
import type { SidebarFavorite } from '~/modules/sidebars/sidebar-favorites/sidebarFavorites';

export function useSidebarFavoriteChannels(favorites: SidebarFavorite[]) {
  const [channels, setChannels] = useState<Map<string, FollowedChannel>>(() => new Map());
  const [error, setError] = useState(false);
  const requestKey = JSON.stringify(
    favorites
      .map(({ slug, username, profilePicture }) => ({ slug, username, profilePicture }))
      .sort((a, b) => a.slug.localeCompare(b.slug)),
  );

  useEffect(() => {
    const favorites = JSON.parse(requestKey) as Omit<SidebarFavorite, 'groupId'>[];
    if (!favorites.length) return;
    const saved = new Map(favorites.map((channel) => [channel.slug, channel]));
    const controller = new AbortController();
    let loading = false;
    let refreshed = 0;
    const refresh = async (): Promise<void> => {
      if (loading || controller.signal.aborted || Date.now() - refreshed < 60_000) return;
      loading = true;
      const started = Date.now();
      try {
        const followed = await getFollowedChannels(controller.signal).catch((error: unknown) => {
          if (controller.signal.aborted) throw error;
          return [];
        });
        const next = new Map(
          followed
            .filter((channel) => saved.has(channel.channelSlug.toLowerCase()))
            .map((channel) => [channel.channelSlug.toLowerCase(), channel]),
        );
        const missing = await Promise.allSettled(
          [...saved]
            .filter(([slug]) => !next.has(slug))
            .map(async ([slug, favorite]) => {
              const channel = await getChannel(slug, controller.signal);
              const stream = asRecord(channel.livestream);
              const category = Array.isArray(stream?.categories) ? asRecord(stream.categories[0]) : null;
              const result: FollowedChannel = {
                channelSlug: slug,
                username: favorite.username,
                profilePicture: favorite.profilePicture,
                categoryName: typeof category?.name === 'string' ? category.name : '',
                sessionTitle: typeof stream?.session_title === 'string' ? stream.session_title : '',
                isLive: Boolean(stream),
                viewerCount: typeof stream?.viewer_count === 'number' ? stream.viewer_count : 0,
                showViewerCount: typeof stream?.viewer_count === 'number' && stream.show_view_count !== false,
              };
              return result;
            }),
        );
        missing.forEach((result) => {
          if (result.status === 'fulfilled') next.set(result.value.channelSlug, result.value);
        });
        if (controller.signal.aborted) return;
        setChannels(next);
        setError(missing.some((result) => result.status === 'rejected'));
        refreshed = started;
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        loading = false;
      }
    };
    const onFocus = (): void => {
      void refresh();
    };
    void refresh();
    const timer = window.setInterval(onFocus, 60_000);
    window.addEventListener('focus', onFocus);
    return (): void => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [requestKey]);

  return { channels, error };
}
