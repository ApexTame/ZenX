import { useEffect, useRef, useState } from 'react';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import DownloadIcon from '~/assets/Icons/ModuleIcons/DownloadIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';
import type { MediaDownloadFormat, MediaVariant } from '~/lib/mediaDownload';
import {
  estimateMediaDownloadBytes,
  formatMediaDownloadBytes,
  sanitizeMediaFileName,
  downloadMedia,
  loadMediaVariants,
} from '~/lib/mediaDownload';

import type { VodPlayback } from '~/store/vodPlayback';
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

interface DownloadState {
  status: 'idle' | 'downloading' | 'error';
  error: string;
  progress: DownloadProgress;
}

function getVariantDetail(variant: MediaVariant): string {
  const frameRate = variant.frameRate ? `${Math.round(variant.frameRate)} FPS` : '';
  const resolution = variant.width && variant.height ? `${variant.width}×${variant.height}` : variant.label;
  return [resolution, frameRate].filter(Boolean).join(' · ');
}

function getExtension(format: MediaDownloadFormat): string {
  return format === 'mp4' ? '.mp4' : '.mp3';
}

function getDownloadFileName(value: string, format: MediaDownloadFormat): string {
  const baseName = value.replace(/\.(?:mp3|mp4|ts)$/iu, '');
  return `${sanitizeMediaFileName(baseName)}${getExtension(format)}`;
}

export default function VodDownloaderPanel({ playback, onClose }: VodDownloaderPanelProps): React.JSX.Element {
  const [qualities, setQualities] = useState<{ variants: MediaVariant[]; selectedId: string }>({
    variants: [],
    selectedId: '',
  });
  const { variants, selectedId: selectedVariantId } = qualities;
  const [format, setFormat] = useState<MediaDownloadFormat>('mp4');
  const [fileName, setFileName] = useState(() => sanitizeMediaFileName(`${playback.channelName} - ${playback.title}`));
  const [range, setRange] = useState({ start: 0, end: playback.duration });
  const { start, end } = range;
  const [download, setDownload] = useState<DownloadState>({
    status: 'idle',
    error: '',
    progress: { completedSegments: 0, totalSegments: 0, downloadedBytes: 0 },
  });
  const { status: state, error, progress } = download;
  const downloadController = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadMediaVariants(playback.manifestUrl, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setQualities({ variants: items, selectedId: items[0]?.id ?? '' });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setDownload((current) => ({
          ...current,
          status: 'error',
          error: reason instanceof Error ? reason.message : 'The VOD qualities could not be loaded.',
        }));
      });
    return (): void => controller.abort();
  }, [playback.manifestUrl]);

  useEffect(
    () => (): void => {
      downloadController.current?.abort();
      downloadController.current = null;
    },
    [],
  );

  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId) ?? null;
  const validRange = start >= 0 && end > start && end <= playback.duration + 1;
  const selectedDuration = validRange ? end - start : 0;
  const estimatedSize = selectedVariant
    ? formatMediaDownloadBytes(estimateMediaDownloadBytes(selectedVariant, selectedDuration, format))
    : '';
  const progressPercent = progress.totalSegments
    ? Math.round((progress.completedSegments / progress.totalSegments) * 100)
    : 0;
  const disabledReason = !selectedVariant
    ? error || 'Waiting for the VOD download source to load.'
    : !validRange
      ? 'Choose a valid time range within this VOD.'
      : !fileName.trim()
        ? 'Enter a file name before downloading.'
        : '';
  const downloadLabel = !selectedVariant
    ? 'Loading qualities'
    : format === 'mp3'
      ? 'Download MP3'
      : `Download ${selectedVariant.label}`;

  const selectCurrentTime = (): void => {
    const video = document.querySelector<HTMLVideoElement>('#video-player');
    setRange({ start: Math.min(Math.floor(video?.currentTime ?? 0), Math.max(0, end - 1)), end });
  };

  const selectFullVod = (): void => {
    setRange({ start: 0, end: playback.duration });
  };

  const startDownload = async (): Promise<void> => {
    if (!selectedVariant || disabledReason || downloadController.current) return;

    const controller = new AbortController();
    downloadController.current = controller;
    setDownload({
      status: 'downloading',
      error: '',
      progress: { completedSegments: 0, totalSegments: 0, downloadedBytes: 0 },
    });

    try {
      await downloadMedia({
        variant: selectedVariant,
        format,
        fileName: getDownloadFileName(fileName, format),
        start,
        end,
        pageDocument: document,
        signal: controller.signal,
        onProgress: (nextProgress): void => {
          if (downloadController.current === controller)
            setDownload((current) => ({ ...current, progress: nextProgress }));
        },
      });
      if (downloadController.current === controller) setDownload((current) => ({ ...current, status: 'idle' }));
    } catch (reason: unknown) {
      if (downloadController.current !== controller) return;
      if (reason instanceof DOMException && reason.name === 'AbortError') {
        setDownload((current) => ({ ...current, status: 'idle' }));
        return;
      }
      setDownload((current) => ({
        ...current,
        status: 'error',
        error: reason instanceof Error ? reason.message : 'The VOD could not be downloaded.',
      }));
    } finally {
      if (downloadController.current === controller) downloadController.current = null;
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
                onClick={() => setQualities({ variants, selectedId: variant.id })}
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
