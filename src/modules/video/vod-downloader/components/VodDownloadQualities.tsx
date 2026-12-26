import type { MediaVariant } from '~/lib/mediaDownload';

interface VodDownloadQualitiesProps {
  variants: MediaVariant[];
  error: string;
  onRetry: () => void;
  selectedId: string;
  disabled: boolean;
  onSelect: (id: string) => void;
}

function getVariantDetail(variant: MediaVariant): string {
  const frameRate = variant.frameRate ? `${Math.round(variant.frameRate)} FPS` : '';
  const resolution = variant.width && variant.height ? `${variant.width}×${variant.height}` : '';
  return [resolution, frameRate].filter(Boolean).join(' · ');
}

export function VodDownloadQualities({
  variants,
  error,
  onRetry,
  selectedId,
  disabled,
  onSelect,
}: VodDownloadQualitiesProps): React.JSX.Element {
  return (
    <div className="zenx-downloader-group">
      <span>Quality</span>
      <div className="zenx-downloader-qualities">
        {variants.length ? (
          variants.map((variant) => {
            const detail = getVariantDetail(variant);
            return (
              <button
                key={variant.id}
                className={variant.id === selectedId ? 'selected' : ''}
                aria-pressed={variant.id === selectedId}
                disabled={disabled}
                onClick={() => onSelect(variant.id)}
              >
                <span>{variant.label}</span>
                {detail && <span className="zenx-downloader-quality-info">{detail}</span>}
              </button>
            );
          })
        ) : error ? (
          <>
            <div className="zenx-downloader-loading" role="alert">
              {error}
            </div>
            <button type="button" disabled={disabled} onClick={onRetry}>
              Retry qualities
            </button>
          </>
        ) : (
          <div className="zenx-downloader-loading">Loading source qualities…</div>
        )}
      </div>
    </div>
  );
}
