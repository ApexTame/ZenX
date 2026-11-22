import { useClipDownload } from '~/modules/video/clean-clips/useClipDownload';
import '~/assets/Scss/modules/clean-clips.scss';

interface CleanClipDownloadProps {
  clipId: string;
  onClose: () => void;
  buttonClassName: string;
}

export default function CleanClipDownload({
  clipId,
  onClose,
  buttonClassName,
}: CleanClipDownloadProps): React.JSX.Element {
  const { source, busy, progress, error, downloaded, download } = useClipDownload(clipId);
  return (
    <div className="zenx-clip-download">
      <p>ZenX downloads the original clip without the added KICK watermark or outro.</p>
      {(error || downloaded || busy) && (
        <p aria-live="polite">{error || (downloaded ? 'Downloaded' : 'Close this dialog to cancel.')}</p>
      )}
      <button
        className={buttonClassName}
        disabled={!source || busy || downloaded}
        onClick={(event) => {
          event.preventDefault();
          void download();
        }}
      >
        {downloaded
          ? 'Downloaded'
          : busy
            ? `Downloading… ${progress}%`
            : !source && !error
              ? 'Loading clip…'
              : 'Download clip'}
      </button>
      {busy && (
        <button
          className="cancel"
          onClick={(event) => {
            event.preventDefault();
            onClose();
          }}
        >
          Cancel download
        </button>
      )}
    </div>
  );
}
