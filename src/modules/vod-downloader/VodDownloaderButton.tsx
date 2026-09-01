import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import DownloadIcon from '~/assets/Icons/ModuleIcons/DownloadIcon';
import { getKickRoute } from '~/common/playback';
import { vodPlayback } from '~/lib/vodPlayback';
import VodDownloaderPanel from '~/modules/vod-downloader/VodDownloaderPanel';

export default function VodDownloaderButton(): React.JSX.Element {
  const playback = useSyncExternalStore(vodPlayback.subscribe, vodPlayback.getSnapshot, vodPlayback.getSnapshot);
  const [open, setOpen] = useState(false);
  const close = useCallback((): void => setOpen(false), []);
  const route = getKickRoute(location.pathname, location.search);
  const currentPlayback = route.kind === 'vod' && playback?.videoId === route.videoId ? playback : null;

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return (): void => document.removeEventListener('keydown', handleKeyDown, true);
  }, [close, open]);

  return (
    <>
      <button
        className="zenx-vod-downloader-button"
        aria-label={currentPlayback ? 'Download VOD' : 'Preparing VOD download'}
        aria-expanded={open}
        disabled={!currentPlayback}
        onClick={() => setOpen((current) => !current)}
      >
        <DownloadIcon />
        Download
      </button>

      {open &&
        currentPlayback &&
        createPortal(
          <div
            className="zenx-vod-downloader-layer"
            onPointerDown={(event) => event.target === event.currentTarget && close()}
          >
            <VodDownloaderPanel key={currentPlayback.videoId} playback={currentPlayback} onClose={close} />
          </div>,
          document.body,
        )}
    </>
  );
}
