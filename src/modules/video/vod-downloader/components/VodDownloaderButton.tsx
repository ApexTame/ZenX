import { createPortal } from 'react-dom';
import DownloadIcon from '~/assets/Icons/ModuleIcons/DownloadIcon';
import { Tooltip } from '~/UI/Tooltip';
import VodDownloaderPanel from '~/modules/video/vod-downloader/components/VodDownloaderPanel';
import { useVodDownloaderButton } from '~/modules/video/vod-downloader/useVodDownloaderButton';

export default function VodDownloaderButton({ host }: { host: HTMLElement }): React.JSX.Element {
  const { currentPlayback, downloadHint, open, close, toggle } = useVodDownloaderButton(host.ownerDocument);
  return (
    <>
      <Tooltip content={downloadHint}>
        <span
          className="zenx-downloader-trigger"
          tabIndex={!currentPlayback ? 0 : undefined}
          aria-label={!currentPlayback ? downloadHint : undefined}
        >
          <button
            type="button"
            className="zenx-downloader-button"
            aria-label={downloadHint}
            aria-expanded={open}
            disabled={!currentPlayback}
            onClick={toggle}
          >
            <DownloadIcon />
            Download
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
            <VodDownloaderPanel key={currentPlayback.videoId} playback={currentPlayback} host={host} onClose={close} />
          </div>,
          host.ownerDocument.body,
        )}
    </>
  );
}
