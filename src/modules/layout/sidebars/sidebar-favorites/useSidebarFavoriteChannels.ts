import { useEffect, useMemo, useState } from 'react';
import { asRecord } from '~/common/objects';
import { getChannel } from '~/lib/Kick/getChannel';
import type { FollowedChannel } from '~/types/channel';
import type { SidebarFavorite } from '~/modules/layout/sidebars/sidebar-favorites/sidebarFavorites';

export function useSidebarFavoriteChannels(favorites: SidebarFavorite[], followed: FollowedChannel[], ready: boolean) {
  const followedSlugs = new Set(followed.map((channel) => channel.channelSlug));
  const requestKey = JSON.stringify(ready ? favorites.filter(({ slug }) => !followedSlugs.has(slug)) : []);
  const [result, setResult] = useState({ key: '', channels: new Map<string, FollowedChannel>(), error: false });

  useEffect(() => {
    const missing = JSON.parse(requestKey) as SidebarFavorite[];
    if (!missing.length) return;
    const controller = new AbortController();
    let loading = false;
    let refreshed = 0;
    const refresh = async (): Promise<void> => {
      if (loading || controller.signal.aborted || Date.now() - refreshed < 60_000) return;
      loading = true;
      const responses = await Promise.allSettled(
        missing.map(async (favorite): Promise<FollowedChannel> => {
          const channel = await getChannel(favorite.slug, controller.signal);
          const stream = asRecord(channel.livestream);
          const category = Array.isArray(stream?.categories) ? asRecord(stream.categories[0]) : null;
          return {
            channelId: channel.id,
            channelSlug: favorite.slug,
            username: favorite.username,
            profilePicture: favorite.profilePicture,
            categoryName: typeof category?.name === 'string' ? category.name : '',
            sessionTitle: typeof stream?.session_title === 'string' ? stream.session_title : '',
            isLive: Boolean(stream),
            viewerCount: typeof stream?.viewer_count === 'number' ? stream.viewer_count : 0,
            showViewerCount: stream?.show_view_count !== false,
          };
        }),
      );
      loading = false;
      if (controller.signal.aborted) return;
      refreshed = Date.now();
      setResult({
        key: requestKey,
        channels: new Map(
          responses.flatMap((response) =>
            response.status === 'fulfilled' ? [[response.value.channelSlug, response.value] as const] : [],
          ),
        ),
        error: responses.some((response) => response.status === 'rejected'),
      });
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

  const channels = useMemo(() => {
    const channels = new Map(result.key === requestKey ? result.channels : []);
    followed.forEach((channel) => channels.set(channel.channelSlug, channel));
    return channels;
  }, [result, requestKey, followed]);
  return { channels, error: result.key === requestKey && result.error };
}
