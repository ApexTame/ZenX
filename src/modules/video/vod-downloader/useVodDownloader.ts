import { useEffect, useRef, useState } from 'react';
import type { MediaDownloadFormat, MediaVariant } from '~/lib/mediaDownload';
import {
  estimateMediaDownloadBytes,
  formatMediaDownloadBytes,
  sanitizeMediaFileName,
  downloadMedia,
  loadMediaVariants,
} from '~/lib/mediaDownload';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { withTimeoutSignal } from '~/lib/http';
import type { VodPlayback } from '~/store/vodPlayback';

interface QualityState {
  manifestUrl: string;
  variants: MediaVariant[];
  selectedId: string;
  error: string;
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

function getExtension(format: MediaDownloadFormat): string {
  return format === 'mp4' ? '.mp4' : '.mp3';
}

function getDownloadFileName(value: string, format: MediaDownloadFormat): string {
  const baseName = value.replace(/\.(?:mp3|mp4|ts)$/iu, '');
  return `${sanitizeMediaFileName(baseName)}${getExtension(format)}`;
}

export function useVodDownloader(playback: VodPlayback, host: HTMLElement) {
  const { manifestUrl, duration } = playback;
  const [qualities, setQualities] = useState<QualityState | null>(null);
  if (qualities && qualities.manifestUrl !== manifestUrl) setQualities(null);
  const loadingQualities = !qualities;
  const variants = qualities?.variants ?? [];
  const selectedVariantId = qualities?.selectedId ?? '';
  const qualityError = qualities?.error ?? '';
  const [format, setFormat] = useState<MediaDownloadFormat>('mp4');
  const [fileName, setFileName] = useState(() => sanitizeMediaFileName(`${playback.channelName} - ${playback.title}`));
  const [range, setRange] = useState<{ start: number; end: number } | null>(null);
  const { start, end } = range ?? { start: 0, end: duration };
  const [download, setDownload] = useState<DownloadState>({
    status: 'idle',
    error: '',
    progress: { completedSegments: 0, totalSegments: 0, downloadedBytes: 0 },
  });
  const { status: state, error, progress } = download;
  const downloadController = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!loadingQualities) return;
    const controller = new AbortController();
    loadMediaVariants(manifestUrl, withTimeoutSignal(15_000, controller.signal))
      .then((items) => {
        if (controller.signal.aborted) return;
        setQualities({
          manifestUrl,
          variants: items,
          selectedId: items[0]?.id ?? '',
          error: items.length ? '' : 'This VOD has no supported download qualities.',
        });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setQualities({
          manifestUrl,
          variants: [],
          selectedId: '',
          error: reason instanceof Error && reason.message ? reason.message : 'The VOD qualities could not be loaded.',
        });
      });
    return (): void => controller.abort();
  }, [manifestUrl, loadingQualities]);

  useEffect(
    () => (): void => {
      downloadController.current?.abort();
      downloadController.current = null;
    },
    [],
  );

  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId) ?? null;
  const validRange = duration > 0 && start >= 0 && end > start && end <= duration;
  const rangeError = validRange
    ? ''
    : duration
      ? 'Choose a valid time range within this VOD.'
      : 'Waiting for the VOD duration.';
  const estimatedSize =
    selectedVariant && validRange && (format === 'mp3' || selectedVariant.bandwidth > 0)
      ? formatMediaDownloadBytes(estimateMediaDownloadBytes(selectedVariant, end - start, format))
      : '';
  const progressPercent = progress.totalSegments
    ? Math.round((progress.completedSegments / progress.totalSegments) * 100)
    : 0;
  const disabledReason = !selectedVariant
    ? qualityError || 'Waiting for the VOD download source to load.'
    : rangeError || (!fileName.trim() ? 'Enter a file name before downloading.' : '');
  const downloadLabel = loadingQualities
    ? 'Loading qualities'
    : format === 'mp3'
      ? 'Download MP3'
      : `Download ${selectedVariant?.label ?? 'MP4'}`;

  const selectCurrentTime = (): void => {
    const video = getPlayerVideo(host);
    if (!video || !duration || !Number.isFinite(video.currentTime)) return;
    const current = Math.max(0, Math.min(Math.floor(video.currentTime), duration - 1));
    setRange({ start: current, end: end > current && end <= duration ? end : duration });
  };

  const selectFullVod = (): void => {
    setRange(null);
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
        pageDocument: host.ownerDocument,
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

  const selectQuality = (selectedId: string): void => setQualities((current) => current && { ...current, selectedId });
  return {
    variants,
    qualityError,
    retryQualities: (): void => setQualities(null),
    selectedVariantId,
    selectedVariant,
    format,
    fileName,
    start,
    end,
    state,
    error,
    rangeError,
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
  };
}
