import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import DownloadIcon from '~/assets/Icons/ModuleIcons/DownloadIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';
import type { MediaDownloadFormat, MediaVariant } from '~/lib/mediaDownload';
import type { VodPlayback } from '~/store/vodPlayback';
import VodDurationSlider from '~/modules/vod-downloader/VodDurationSlider';
import { useVodDownloader } from '~/modules/vod-downloader/useVodDownloader';

interface VodDownloaderPanelProps {
  playback: VodPlayback;
  host: HTMLElement;
  onClose: () => void;
}
function getVariantDetail(variant: MediaVariant): string {
  const frameRate = variant.frameRate ? `${Math.round(variant.frameRate)} FPS` : '';
  const resolution = variant.width && variant.height ? `${variant.width}×${variant.height}` : variant.label;
  return [resolution, frameRate].filter(Boolean).join(' · ');
}

export default function VodDownloaderPanel({ playback, host, onClose }: VodDownloaderPanelProps): React.JSX.Element {
  const {
    variants,
    selectedVariantId,
    selectedVariant,
    format,
    fileName,
    start,
    end,
    state,
    error,
    validRange,
    estimatedSize,
    progressPercent,
    disabledReason,
    downloadLabel,
    setFileName,
    setFormat,
    setRange,
    selectQuality,
    selectCurrentTime,
    selectFullVod,
    startDownload,
    cancelDownload,
  } = useVodDownloader(playback, host);
  return (
    <div className="zenx-vod-downloader-panel" aria-label="VOD downloader">
      <div className="zenx-vod-downloader-heading">
        <div>
          <span>Download VOD</span>
          <small>{playback.channelName}</small>
        </div>
        <button aria-label="Close VOD downloader" disabled={state === 'downloading'} onClick={onClose}>
          <CloseIcon />
        </button>
      </div>

      <div className="zenx-vod-downloader-title" title={playback.title}>
        {playback.title}
      </div>

      <label className="zenx-vod-downloader-field">
        <span>File name</span>
        <input value={fileName} maxLength={120} onChange={(event) => setFileName(event.target.value)} />
      </label>

      <div className="zenx-vod-downloader-group">
        <span>Quality</span>
        <div className="zenx-vod-downloader-qualities">
          {variants.length ? (
            variants.map((variant) => (
              <button
                key={variant.id}
                className={variant.id === selectedVariantId ? 'selected' : ''}
                aria-pressed={variant.id === selectedVariantId}
                disabled={state === 'downloading'}
                onClick={() => selectQuality(variant.id)}
              >
                <span>{variant.label}</span>
                <small>{getVariantDetail(variant)}</small>
              </button>
            ))
          ) : (
            <div className="zenx-vod-downloader-loading">Loading source qualities…</div>
          )}
        </div>
      </div>

      <div className="zenx-vod-downloader-options">
        <div className="zenx-vod-downloader-group">
          <span>Format</span>
          <div className="zenx-vod-downloader-formats">
            {(['mp4', 'mp3'] as MediaDownloadFormat[]).map((item) => (
              <button
                key={item}
                className={item === format ? 'selected' : ''}
                aria-pressed={item === format}
                disabled={state === 'downloading'}
                onClick={() => setFormat(item)}
              >
                {item.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="zenx-vod-downloader-group">
          <span>Duration preset</span>
          <div className="zenx-vod-downloader-presets">
            <button disabled={state === 'downloading'} onClick={selectFullVod}>
              Full VOD
            </button>
            <button disabled={state === 'downloading'} onClick={selectCurrentTime}>
              From current time
            </button>
          </div>
        </div>
      </div>

      <div className="zenx-vod-downloader-group">
        <span>Duration</span>
        <VodDurationSlider
          duration={playback.duration}
          start={start}
          end={end}
          disabled={state === 'downloading'}
          onChange={(nextStart, nextEnd) => {
            setRange({ start: nextStart, end: nextEnd });
          }}
        />
      </div>

      {!validRange && <div className="zenx-vod-downloader-error">Use a valid range within this VOD.</div>}
      {error && <div className="zenx-vod-downloader-error">{error}</div>}

      <div className="zenx-vod-downloader-summary">
        <span>{selectedVariant ? `${estimatedSize} estimated` : 'Reading VOD source…'}</span>
        <span>{format === 'mp4' ? 'Player-friendly MP4 · source-segment range' : 'Audio-only MP3 · 192 kbps'}</span>
      </div>

      {state === 'downloading' && (
        <>
          <div aria-live="polite">Downloading… {progressPercent}%</div>
          <div className="zenx-vod-downloader-progress">
            <span style={{ width: `${progressPercent}%` }} />
          </div>
        </>
      )}

      <div className="zenx-vod-downloader-actions">
        {state === 'downloading' ? (
          <button className="cancel" onClick={cancelDownload}>
            Cancel download
          </button>
        ) : (
          <Tooltip content={disabledReason || downloadLabel}>
            <span tabIndex={disabledReason ? 0 : undefined} aria-label={disabledReason || undefined}>
              <button className="download" disabled={Boolean(disabledReason)} onClick={() => void startDownload()}>
                <DownloadIcon />
                {downloadLabel}
              </button>
            </span>
          </Tooltip>
        )}
      </div>
    </div>
  );
}
