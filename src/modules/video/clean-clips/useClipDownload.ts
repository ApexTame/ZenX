import { useEffect, useRef, useState } from 'react';
import type { KickClipSource } from '~/lib/Kick/getClips';
import { getKickClipSource } from '~/lib/Kick/getClips';
import type { MediaDownloadFormat, MediaVariant } from '~/lib/mediaDownload';
import {
  downloadMedia,
  estimateMediaDownloadBytes,
  formatMediaDownloadBytes,
  loadMediaVariants,
  sanitizeMediaFileName,
} from '~/lib/mediaDownload';

interface LoadedClip {
  clip: KickClipSource;
  variants: MediaVariant[];
  isHls: boolean;
}

function getExtension(format: MediaDownloadFormat): string {
  return format === 'mp4' ? '.mp4' : '.mp3';
}

function getDownloadFileName(value: string, format: MediaDownloadFormat): string {
  const baseName = value.replace(/\.(?:mp3|mp4|ts)$/iu, '');
  return `${sanitizeMediaFileName(baseName)}${getExtension(format)}`;
}

export function useClipDownload(clipId: string, pageDocument: Document) {
  const transfer = useRef<AbortController | null>(null);
  const [loaded, setLoaded] = useState<LoadedClip | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [format, setFormat] = useState<MediaDownloadFormat>('mp4');
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    const loading = new AbortController();
    (async (): Promise<void> => {
      try {
        const clip = await getKickClipSource(clipId, loading.signal);
        const isHls = new URL(clip.url).pathname.endsWith('.m3u8');
        const parsedVariants = isHls ? await loadMediaVariants(clip.url, loading.signal) : [];
        loading.signal.throwIfAborted();
        const sortedVariants = [...parsedVariants].sort((left, right) => right.bandwidth - left.bandwidth);
        const variants = sortedVariants.length
          ? sortedVariants
          : [
              {
                id: clipId,
                label: 'Source',
                width: 0,
                height: 0,
                frameRate: 0,
                bandwidth: 0,
                playlistUrl: clip.url,
              },
            ];
        setLoaded({ clip, variants, isHls });
        setSelectedVariantId(variants[0]?.id ?? '');
        setFileName(sanitizeMediaFileName(`${clip.channelName} - Clip - ${clip.title}`));
      } catch (reason: unknown) {
        if (!loading.signal.aborted) {
          setError(reason instanceof Error ? reason.message : 'Could not load this clip.');
        }
      }
    })();

    return (): void => {
      loading.abort();
      transfer.current?.abort();
      transfer.current = null;
    };
  }, [clipId]);

  const variants = loaded?.variants ?? [];
  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId) ?? variants[0] ?? null;
  const effectiveFormat: MediaDownloadFormat = loaded?.isHls ? format : 'mp4';
  const estimatedSize =
    loaded && selectedVariant && (effectiveFormat === 'mp3' || selectedVariant.bandwidth > 0)
      ? formatMediaDownloadBytes(estimateMediaDownloadBytes(selectedVariant, loaded.clip.duration, effectiveFormat))
      : '';

  const selectQuality = (variantId: string): void => {
    setSelectedVariantId(variantId);
    setDownloaded(false);
  };

  const selectFormat = (nextFormat: MediaDownloadFormat): void => {
    setFormat(nextFormat);
    setDownloaded(false);
  };

  const updateFileName = (value: string): void => {
    setFileName(value);
    setDownloaded(false);
  };

  const cancel = (): void => {
    transfer.current?.abort();
  };

  const download = async (): Promise<void> => {
    if (!loaded || !selectedVariant || !fileName.trim() || transfer.current) return;
    const controller = new AbortController();
    transfer.current = controller;
    setBusy(true);
    setError('');
    setProgress(0);
    setDownloaded(false);
    try {
      // Start the picker in this click's user activation, before fetching any media.
      await downloadMedia({
        variant: selectedVariant,
        format: effectiveFormat,
        fileName: getDownloadFileName(fileName, effectiveFormat),
        duration: loaded.clip.duration,
        start: 0,
        end: Number.POSITIVE_INFINITY,
        pageDocument,
        signal: controller.signal,
        onProgress: ({ completedSegments, totalSegments }): void => {
          if (transfer.current === controller && totalSegments > 0) {
            setProgress(Math.round((completedSegments / totalSegments) * 100));
          }
        },
      });
      if (transfer.current === controller) {
        setProgress(100);
        setDownloaded(true);
      }
    } catch (reason: unknown) {
      if (transfer.current === controller && !(reason instanceof DOMException && reason.name === 'AbortError')) {
        setError(reason instanceof Error ? reason.message : 'Could not download the clip. Try again.');
      }
    } finally {
      if (transfer.current === controller) {
        transfer.current = null;
        setBusy(false);
      }
    }
  };

  return {
    clip: loaded?.clip ?? null,
    isHls: loaded?.isHls ?? false,
    variants,
    selectedVariant,
    format: effectiveFormat,
    fileName,
    estimatedSize,
    busy,
    progress,
    error,
    downloaded,
    selectQuality,
    selectFormat,
    updateFileName,
    download,
    cancel,
  };
}
