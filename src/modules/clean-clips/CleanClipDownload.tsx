import { useEffect, useRef, useState } from 'react';
import { getKickClipSource } from '~/lib/Kick/getClips';
import { downloadMedia, loadMediaVariants, sanitizeMediaFileName } from '~/lib/mediaDownload';
import type { MediaVariant, PreparedDownload } from '~/lib/mediaDownload';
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
  const transfer = useRef<AbortController | null>(null);
  const prepared = useRef<PreparedDownload | null>(null);
  const [source, setSource] = useState<{ fileName: string; variant: MediaVariant; duration: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [readyUrl, setReadyUrl] = useState('');

  useEffect(() => {
    const loading = new AbortController();
    void (async (): Promise<void> => {
      try {
        const clip = await getKickClipSource(clipId, loading.signal);
        const variants = new URL(clip.url).pathname.endsWith('.m3u8')
          ? await loadMediaVariants(clip.url, loading.signal)
          : [];
        loading.signal.throwIfAborted();
        const variant = variants.sort((left, right) => right.bandwidth - left.bandwidth)[0] ?? {
          id: clipId,
          label: 'Source',
          width: 0,
          height: 0,
          frameRate: 0,
          bandwidth: 0,
          playlistUrl: clip.url,
        };
        setSource({
          fileName: `${sanitizeMediaFileName(`${clip.channelName} - Clip - ${clip.title}`)}.mp4`,
          variant,
          duration: clip.duration,
        });
      } catch (error: unknown) {
        if (!loading.signal.aborted) setError(error instanceof Error ? error.message : 'Could not load this clip.');
      }
    })();
    return (): void => {
      loading.abort();
      transfer.current?.abort();
      const file = prepared.current;
      if (file) window.setTimeout(file.dispose, 60_000);
    };
  }, [clipId]);

  const download = async (): Promise<void> => {
    if (!source || transfer.current) return;
    const controller = new AbortController();
    transfer.current = controller;
    setBusy(true);
    setError('');
    setProgress(0);
    try {
      // Start the picker in this click's user activation, before fetching any media.
      await downloadMedia({
        variant: source.variant,
        format: 'mp4',
        fileName: source.fileName,
        duration: source.duration,
        start: 0,
        end: Number.POSITIVE_INFINITY,
        pageDocument: document,
        signal: controller.signal,
        onProgress: ({ completedSegments, totalSegments }): void => {
          if (!controller.signal.aborted) setProgress(Math.round((completedSegments / totalSegments) * 100));
        },
        onReady: (file): void => {
          if (controller.signal.aborted) {
            file.dispose();
            return;
          }
          prepared.current = file;
          setReadyUrl(file.url);
        },
      });
      if (!controller.signal.aborted && !prepared.current) setSaved(true);
    } catch (error: unknown) {
      if (!controller.signal.aborted && !(error instanceof DOMException && error.name === 'AbortError')) {
        setError(error instanceof Error ? error.message : 'Could not download the clip. Try again.');
      }
    } finally {
      transfer.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <div className="zenx-clip-download">
      <p>ZenX downloads the original clip without the added KICK watermark or outro.</p>
      {(error || saved || readyUrl || busy) && (
        <p aria-live="polite">
          {error ||
            (saved ? 'Downloaded' : readyUrl ? 'Your clip is ready to download.' : 'Close this dialog to cancel.')}
        </p>
      )}
      {readyUrl ? (
        <a className={buttonClassName} href={readyUrl} download={source?.fileName}>
          Download clip
        </a>
      ) : (
        <button
          className={buttonClassName}
          disabled={!source || busy || saved}
          onClick={(event) => {
            event.preventDefault();
            void download();
          }}
        >
          {saved
            ? 'Downloaded'
            : busy
              ? `Downloading… ${progress}%`
              : !source && !error
                ? 'Loading clip…'
                : 'Download clip'}
        </button>
      )}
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
