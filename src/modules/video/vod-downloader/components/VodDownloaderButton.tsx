import { createPortal } from 'react-dom';
import DownloadIcon from '~/assets/Icons/ModuleIcons/DownloadIcon';
import { Tooltip } from '~/UI/Tooltip';
import VodDownloaderPanel from '~/modules/video/vod-downloader/components/VodDownloaderPanel';
import { useVodDownloaderButton } from '~/modules/video/vod-downloader/useVodDownloaderButton';

export default function VodDownloaderButton({ host }: { host: HTMLElement }): React.JSX.Element {
  const { currentPlayback, downloadHint, canRetry, open, close, toggle } = useVodDownloaderButton(host.ownerDocument);
  const disabled = !currentPlayback && !canRetry;
  return (
    <>
      <Tooltip content={downloadHint}>
        <span
          className="zenx-downloader-trigger"
          tabIndex={disabled ? 0 : undefined}
          aria-label={disabled ? downloadHint : undefined}
        >
          <button
            type="button"
            className="zenx-downloader-button"
            aria-label={downloadHint}
            aria-expanded={open}
            disabled={disabled}
            onClick={toggle}
          >
            <DownloadIcon />
            {canRetry ? 'Retry' : 'Download'}
          </button>
        </span>
      </Tooltip>

      {open &&
        currentPlayback &&
        createPortal(
          <div
            className="zenx-downloader-layer"
            onPointerDown={(event) => event.target === event.currentTarget && close()}
          >
            <VodDownloaderPanel
              key={currentPlayback.videoId.toLowerCase()}
              playback={currentPlayback}
              host={host}
              onClose={close}
            />
          </div>,
          host.ownerDocument.body,
        )}
    </>
  );
}
