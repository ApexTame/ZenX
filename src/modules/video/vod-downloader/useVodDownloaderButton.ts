import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import { withTimeoutSignal } from '~/lib/http';
import { getVodPlayback } from '~/lib/Kick/getVideo';
import { vodPlayback } from '~/store/vodPlayback';

const playbackFallbackDelay = 1_500;

export function useVodDownloaderButton(pageDocument: Document) {
  const route = getKickRoute(pageDocument.location.pathname, pageDocument.location.search);
  const videoId = route.kind === 'vod' ? route.videoId : null;
  const getPlayback = () => (videoId ? vodPlayback.getByVideoId(videoId) : null);
  const currentPlayback = useSyncExternalStore(vodPlayback.subscribe, getPlayback, getPlayback);
  const [open, setOpen] = useState(false);
  const close = useCallback((): void => setOpen(false), []);
  const [lookup, setLookup] = useState<{ id: string; failed: boolean } | null>(null);
  const missingVideoId = currentPlayback ? null : videoId;
  const retry = lookup?.id === missingVideoId ? lookup : null;
  const downloadHint = currentPlayback
    ? 'Download VOD'
    : retry?.failed
      ? 'Could not load VOD playback. Click to retry.'
      : 'Checking VOD availability…';

  useEffect(() => {
    if (!missingVideoId || retry?.failed) return;
    const controller = new AbortController();
    // Kick can request playback before ZenX intercepts fetch. Give its response time to arrive before asking again.
    const timer = setTimeout(
      async () => {
        const resolved = await getVodPlayback(missingVideoId, withTimeoutSignal(15_000, controller.signal)).catch(
          () => null,
        );
        if (controller.signal.aborted || vodPlayback.getByVideoId(missingVideoId)) return;
        if (resolved?.videoId.toLowerCase() === missingVideoId.toLowerCase()) vodPlayback.update(resolved);
        else setLookup({ id: missingVideoId, failed: true });
      },
      retry ? 0 : playbackFallbackDelay,
    );
    return (): void => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [missingVideoId, retry]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    pageDocument.addEventListener('keydown', handleKeyDown, true);
    return (): void => pageDocument.removeEventListener('keydown', handleKeyDown, true);
  }, [close, open, pageDocument]);

  const toggle = (): void => {
    if (retry?.failed) setLookup({ id: retry.id, failed: false });
    else if (currentPlayback) setOpen((current) => !current);
  };
  return { currentPlayback, downloadHint, canRetry: Boolean(retry?.failed), open, close, toggle };
}
