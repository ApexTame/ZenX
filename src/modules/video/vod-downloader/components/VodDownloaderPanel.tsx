import { VodDownloadActions } from '~/modules/video/vod-downloader/components/VodDownloadActions';
import { VodDownloadOptions } from '~/modules/video/vod-downloader/components/VodDownloadOptions';
import { VodDownloadQualities } from '~/modules/video/vod-downloader/components/VodDownloadQualities';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import type { VodPlayback } from '~/store/vodPlayback';
import VodDurationSlider from '~/modules/video/vod-downloader/components/VodDurationSlider';
import { useVodDownloader } from '~/modules/video/vod-downloader/useVodDownloader';

interface VodDownloaderPanelProps {
  playback: VodPlayback;
  host: HTMLElement;
  onClose: () => void;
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
          <span className="zenx-vod-downloader-channel">{playback.channelName}</span>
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

      <VodDownloadQualities
        variants={variants}
        selectedId={selectedVariantId}
        disabled={state === 'downloading'}
        onSelect={selectQuality}
      />

      <VodDownloadOptions
        format={format}
        disabled={state === 'downloading'}
        onFormatChange={setFormat}
        onFullVod={selectFullVod}
        onCurrentTime={selectCurrentTime}
      />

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

      <VodDownloadActions
        downloading={state === 'downloading'}
        progress={progressPercent}
        label={downloadLabel}
        disabledReason={disabledReason}
        onDownload={startDownload}
        onCancel={cancelDownload}
      />
    </div>
  );
}
