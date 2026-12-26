import type { MediaDownloadFormat } from '~/lib/mediaDownload';

interface VodDownloadOptionsProps {
  format: MediaDownloadFormat;
  disabled: boolean;
  hasDuration: boolean;
  onFormatChange: (format: MediaDownloadFormat) => void;
  onFullVod: () => void;
  onCurrentTime: () => void;
}

const formats: MediaDownloadFormat[] = ['mp4', 'mp3'];

export function VodDownloadOptions({
  format,
  disabled,
  hasDuration,
  onFormatChange,
  onFullVod,
  onCurrentTime,
}: VodDownloadOptionsProps): React.JSX.Element {
  return (
    <div className="zenx-downloader-options">
      <div className="zenx-downloader-group">
        <span>Format</span>
        <div className="zenx-downloader-formats">
          {formats.map((item) => (
            <button
              key={item}
              className={item === format ? 'selected' : ''}
              aria-pressed={item === format}
              disabled={disabled}
              onClick={() => onFormatChange(item)}
            >
              {item.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <div className="zenx-downloader-group">
        <span>Duration preset</span>
        <div className="zenx-downloader-presets">
          <button disabled={disabled || !hasDuration} onClick={onFullVod}>
            Full VOD
          </button>
          <button disabled={disabled || !hasDuration} onClick={onCurrentTime}>
            From current time
          </button>
        </div>
      </div>
    </div>
  );
}
