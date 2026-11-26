import { useEffect, useRef } from 'react';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import DownloadIcon from '~/assets/Icons/ModuleIcons/DownloadIcon';
import { formatLocaleDecimal } from '~/common/locale';
import type { MediaDownloadFormat, MediaVariant } from '~/lib/mediaDownload';
import { formatMediaDownloadTime } from '~/lib/mediaDownload';
import { useClipDownload } from '~/modules/video/clean-clips/useClipDownload';
import '~/assets/Scss/modules/clean-clips.scss';

interface CleanClipDownloadProps {
  clipId: string;
  pageDocument: Document;
  onClose: () => void;
}

const formats: Array<{ value: MediaDownloadFormat; label: string }> = [
  { value: 'mp4', label: 'MP4 Video' },
  { value: 'mp3', label: 'MP3 Audio' },
];

function getVariantDetail(variant: MediaVariant): string {
  const details: string[] = [];
  if (variant.width && variant.height) details.push(`${variant.width}×${variant.height}`);
  if (variant.frameRate >= 1) details.push(`${Math.round(variant.frameRate)} fps`);
  if (variant.bandwidth > 0) details.push(`${formatLocaleDecimal(variant.bandwidth / 1_000_000, 1)} Mbps`);
  return details.join(' · ') || 'Original stream';
}

export default function CleanClipDownload({
  clipId,
  pageDocument,
  onClose,
}: CleanClipDownloadProps): React.JSX.Element {
  const {
    clip,
    isHls,
    variants,
    selectedVariant,
    format,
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
  } = useClipDownload(clipId, pageDocument);

  const layerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
      onClose();
    };
    // Shield modal interactions from underlying Kick Radix Dialog FocusScope/DismissableLayer
    // listeners on `document` without interfering with React's portal delegation on `body`.
    const stopUnderlyingDialog = (event: Event): void => {
      const layer = layerRef.current;
      if (layer && event.target instanceof Node && layer.contains(event.target)) {
        event.stopPropagation();
      }
    };
    const root = pageDocument.documentElement;
    pageDocument.addEventListener('keydown', handleKeyDown, true);
    root.addEventListener('pointerdown', stopUnderlyingDialog);
    root.addEventListener('focusin', stopUnderlyingDialog);
    return (): void => {
      pageDocument.removeEventListener('keydown', handleKeyDown, true);
      root.removeEventListener('pointerdown', stopUnderlyingDialog);
      root.removeEventListener('focusin', stopUnderlyingDialog);
    };
  }, [cancel, onClose, pageDocument]);

  const handleClose = (): void => {
    cancel();
    onClose();
  };

  const buttonLabel = !clip
    ? error
      ? 'Clip unavailable'
      : 'Loading clip…'
    : busy
      ? `Downloading… ${progress}%`
      : downloaded
        ? 'Downloaded'
        : format === 'mp3'
          ? 'Download MP3'
          : variants.length > 1 && selectedVariant
            ? `Download ${selectedVariant.label}`
            : 'Download Clip';

  const metaParts: string[] = [];
  if (clip?.channelName) metaParts.push(clip.channelName);
  if (clip?.creatorName) metaParts.push(`Clipped by ${clip.creatorName}`);
  if (clip) metaParts.push(formatMediaDownloadTime(clip.duration));

  return (
    <div
      ref={layerRef}
      className="zenx-clip-layer"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="zenx-clip-modal" role="dialog" aria-modal="true" aria-label="Download clip">
        <div className="zenx-clip-header">
          <div>
            <span>Download Clip</span>
            <span className="zenx-clip-subtitle">Original source without KICK watermark or outro</span>
          </div>
          <button type="button" aria-label="Close clip downloader" onClick={handleClose}>
            <CloseIcon />
          </button>
        </div>

        {clip ? (
          <div className="zenx-clip-preview">
            {clip.thumbnailUrl && <img className="zenx-clip-thumb" src={clip.thumbnailUrl} alt="" />}
            <div className="zenx-clip-info">
              <span className="zenx-clip-title" title={clip.title}>
                {clip.title}
              </span>
              <span className="zenx-clip-meta">{metaParts.join(' · ')}</span>
            </div>
          </div>
        ) : !error ? (
          <div className="zenx-clip-loading">Loading clip details…</div>
        ) : null}

        {clip && (
          <label className="zenx-clip-field">
            <span>File name</span>
            <input
              value={fileName}
              maxLength={120}
              disabled={busy}
              onChange={(event) => updateFileName(event.target.value)}
            />
          </label>
        )}

        {variants.length > 1 && format === 'mp4' && (
          <div className="zenx-clip-group">
            <span>Quality</span>
            <div className="zenx-clip-qualities">
              {variants.map((variant) => (
                <button
                  key={variant.id}
                  type="button"
                  className={variant.id === selectedVariant?.id ? 'selected' : ''}
                  disabled={busy}
                  onClick={() => selectQuality(variant.id)}
                >
                  <span>{variant.label}</span>
                  <span className="zenx-clip-quality-info">{getVariantDetail(variant)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {isHls && (
          <div className="zenx-clip-group">
            <span>Format</span>
            <div className="zenx-clip-formats">
              {formats.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={item.value === format ? 'selected' : ''}
                  disabled={busy}
                  onClick={() => selectFormat(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="zenx-clip-error" role="alert">
            {error}
          </div>
        )}

        {downloaded && !error && (
          <div className="zenx-clip-success" aria-live="polite">
            Clip downloaded cleanly without watermark or outro.
          </div>
        )}

        {clip && (
          <div className="zenx-clip-summary">
            <span>{estimatedSize ? `${estimatedSize} estimated` : 'Original source'}</span>
            <span>{format === 'mp3' ? 'Audio-only MP3 · 192 kbps' : 'Clean MP4 · original quality'}</span>
          </div>
        )}

        {busy && (
          <div className="zenx-clip-progress" aria-live="polite">
            <span style={{ width: `${Math.max(progress, 6)}%` }} />
          </div>
        )}

        <div className="zenx-clip-actions">
          {busy ? (
            <button type="button" className="cancel" onClick={cancel}>
              Cancel download ({progress}%)
            </button>
          ) : (
            <button
              type="button"
              className="download"
              disabled={!clip || !selectedVariant || !fileName.trim()}
              onClick={download}
            >
              <DownloadIcon />
              {buttonLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
