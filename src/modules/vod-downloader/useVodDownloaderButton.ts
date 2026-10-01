import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import { vodPlayback } from '~/store/vodPlayback';

export function useVodDownloaderButton(pageDocument: Document) {
  const playback = useSyncExternalStore(vodPlayback.subscribe, vodPlayback.getSnapshot, vodPlayback.getSnapshot);
  const [open, setOpen] = useState(false);
  const close = useCallback((): void => setOpen(false), []);
  const route = getKickRoute(pageDocument.location.pathname, pageDocument.location.search);
  const currentPlayback = route.kind === 'vod' && playback?.videoId === route.videoId ? playback : null;
  const downloadHint = currentPlayback
    ? 'Download VOD'
    : 'Waiting for Vod to be Available... try again when the Stream is over';

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    pageDocument.addEventListener('keydown', handleKeyDown, true);
    return (): void => pageDocument.removeEventListener('keydown', handleKeyDown, true);
  }, [close, open, pageDocument]);

  return { currentPlayback, downloadHint, open, close, toggle: (): void => setOpen((current) => !current) };
}
