import { useEffect, useMemo, useRef, useState } from 'react';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import DownloadIcon from '~/assets/Icons/ModuleIcons/DownloadIcon';
import type { VodDownloadFormat, VodVariant } from '~/common/vodDownload';
import { estimateVodDownloadBytes, formatVodDownloadBytes, sanitizeVodFileName } from '~/common/vodDownload';
import { downloadVod, loadVodVariants } from '~/lib/vodDownload';
import type { VodPlayback } from '~/lib/vodPlayback';
import VodDurationSlider from '~/modules/vod-downloader/VodDurationSlider';

interface VodDownloaderPanelProps {
  playback: VodPlayback;
  onClose: () => void;
}

interface DownloadProgress {
  completedSegments: number;
  totalSegments: number;
  downloadedBytes: number;
}

type DownloadState = 'idle' | 'downloading' | 'complete' | 'error';

function getVariantDetail(variant: VodVariant): string {
  const frameRate = variant.frameRate ? `${Math.round(variant.frameRate)} FPS` : '';
  const resolution = variant.width && variant.height ? `${variant.width}×${variant.height}` : variant.label;
  return [resolution, frameRate].filter(Boolean).join(' · ');
}

function getExtension(format: VodDownloadFormat): string {
  return format === 'mp4' ? '.mp4' : '.mp3';
}

function getDownloadFileName(value: string, format: VodDownloadFormat): string {
  const baseName = value.replace(/\.(?:mp3|mp4|ts)$/iu, '');
  return `${sanitizeVodFileName(baseName)}${getExtension(format)}`;
}

export default function VodDownloaderPanel({ playback, onClose }: VodDownloaderPanelProps): React.JSX.Element {
  const [variants, setVariants] = useState<VodVariant[]>([]);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [format, setFormat] = useState<VodDownloadFormat>('mp4');
  const [fileName, setFileName] = useState(() => sanitizeVodFileName(`${playback.channelName} - ${playback.title}`));
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(playback.duration);
  const [state, setState] = useState<DownloadState>('idle');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<DownloadProgress>({
    completedSegments: 0,
    totalSegments: 0,
    downloadedBytes: 0,
  });
  const downloadController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadVodVariants(playback.manifestUrl, controller.signal)
      .then((items) => {
        setVariants(items);
        setSelectedVariantId(items[0]?.id ?? '');
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return;
        setError(reason instanceof Error ? reason.message : 'The VOD qualities could not be loaded.');
        setState('error');
      });
    return (): void => controller.abort();
  }, [playback.manifestUrl]);

  useEffect(
    () => (): void => {
      downloadController.current?.abort();
    },
    [],
  );

  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId) ?? null;
  const validRange = start >= 0 && end > start && end <= playback.duration + 1;
  const selectedDuration = validRange ? end - start : 0;
  const estimatedSize = selectedVariant
    ? formatVodDownloadBytes(estimateVodDownloadBytes(selectedVariant, selectedDuration, format))
    : '';
  const progressPercent = progress.totalSegments
    ? Math.round((progress.completedSegments / progress.totalSegments) * 100)
    : 0;
  const downloadLabel = useMemo(() => {
    if (state === 'downloading') return `Saving ${progressPercent}%`;
    if (state === 'complete') return 'Saved';
    if (!selectedVariant) return 'Loading qualities';
    return format === 'mp3' ? 'Download MP3' : `Download ${selectedVariant.label}`;
  }, [format, progressPercent, selectedVariant, state]);

  const useCurrentTime = (): void => {
    const video = document.querySelector<HTMLVideoElement>('#video-player');
    setStart(Math.min(Math.floor(video?.currentTime ?? 0), Math.max(0, end - 1)));
  };

  const useFullVod = (): void => {
    setStart(0);
    setEnd(playback.duration);
  };

  const startDownload = async (): Promise<void> => {
    if (!selectedVariant || !validRange || state === 'downloading') return;

    const controller = new AbortController();
    downloadController.current = controller;
    setState('downloading');
    setError('');
    setProgress({ completedSegments: 0, totalSegments: 0, downloadedBytes: 0 });

    try {
      await downloadVod({
        variant: selectedVariant,
        format,
        fileName: getDownloadFileName(fileName, format),
        start,
        end,
        pageDocument: document,
        signal: controller.signal,
        onProgress: setProgress,
      });
      setState('complete');
    } catch (reason: unknown) {
      if (reason instanceof DOMException && reason.name === 'AbortError') {
        setState('idle');
        return;
      }
      setError(reason instanceof Error ? reason.message : 'The VOD could not be downloaded.');
      setState('error');
    } finally {
      downloadController.current = null;
    }
  };

  const cancelDownload = (): void => downloadController.current?.abort();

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
                onClick={() => setSelectedVariantId(variant.id)}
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
            {(['mp4', 'mp3'] as VodDownloadFormat[]).map((item) => (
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
            <button disabled={state === 'downloading'} onClick={useFullVod}>
              Full VOD
            </button>
            <button disabled={state === 'downloading'} onClick={useCurrentTime}>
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
            setStart(nextStart);
            setEnd(nextEnd);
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
        <div className="zenx-vod-downloader-progress" aria-live="polite">
          <span style={{ width: `${progressPercent}%` }} />
        </div>
      )}

      <div className="zenx-vod-downloader-actions">
        {state === 'downloading' ? (
          <button className="cancel" onClick={cancelDownload}>
            Cancel download
          </button>
        ) : (
          <button
            className="download"
            disabled={!selectedVariant || !validRange || !fileName.trim()}
            onClick={() => void startDownload()}
          >
            <DownloadIcon />
            {downloadLabel}
          </button>
        )}
      </div>
    </div>
  );
}
