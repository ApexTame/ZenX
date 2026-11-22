import DownloadIcon from '~/assets/Icons/ModuleIcons/DownloadIcon';
import { Tooltip } from '~/UI/Tooltip';

interface VodDownloadActionsProps {
  downloading: boolean;
  progress: number;
  label: string;
  disabledReason: string;
  onDownload: () => Promise<void>;
  onCancel: () => void;
}

export function VodDownloadActions({
  downloading,
  progress,
  label,
  disabledReason,
  onDownload,
  onCancel,
}: VodDownloadActionsProps): React.JSX.Element {
  return (
    <>
      {downloading && (
        <>
          <div aria-live="polite">Downloading… {progress}%</div>
          <div className="zenx-vod-downloader-progress">
            <span style={{ width: `${progress}%` }} />
          </div>
        </>
      )}
      <div className="zenx-vod-downloader-actions">
        {downloading ? (
          <button className="cancel" onClick={onCancel}>
            Cancel download
          </button>
        ) : (
          <Tooltip content={disabledReason || label}>
            <span tabIndex={disabledReason ? 0 : undefined} aria-label={disabledReason || undefined}>
              <button className="download" disabled={Boolean(disabledReason)} onClick={() => void onDownload()}>
                <DownloadIcon />
                {label}
              </button>
            </span>
          </Tooltip>
        )}
      </div>
    </>
  );
}
