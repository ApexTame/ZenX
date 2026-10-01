import { createPortal } from 'react-dom';
import DownloadIcon from '~/assets/Icons/ModuleIcons/DownloadIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';
import VodDownloaderPanel from '~/modules/vod-downloader/VodDownloaderPanel';
import { useVodDownloaderButton } from '~/modules/vod-downloader/useVodDownloaderButton';

export default function VodDownloaderButton({ host }: { host: HTMLElement }): React.JSX.Element {
  const { currentPlayback, downloadHint, open, close, toggle } = useVodDownloaderButton(host.ownerDocument);
  return (
    <>
      <Tooltip content={downloadHint}>
        <span tabIndex={!currentPlayback ? 0 : undefined} aria-label={!currentPlayback ? downloadHint : undefined}>
          <button
            className="zenx-vod-downloader-button"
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
            className="zenx-vod-downloader-layer"
            onPointerDown={(event) => event.target === event.currentTarget && close()}
          >
            <VodDownloaderPanel key={currentPlayback.videoId} playback={currentPlayback} host={host} onClose={close} />
          </div>,
          host.ownerDocument.body,
        )}
    </>
  );
}
