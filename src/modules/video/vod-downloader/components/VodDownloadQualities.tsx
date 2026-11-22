import type { MediaVariant } from '~/lib/mediaDownload';

interface VodDownloadQualitiesProps {
  variants: MediaVariant[];
  selectedId: string;
  disabled: boolean;
  onSelect: (id: string) => void;
}

function getVariantDetail(variant: MediaVariant): string {
  const frameRate = variant.frameRate ? `${Math.round(variant.frameRate)} FPS` : '';
  const resolution = variant.width && variant.height ? `${variant.width}×${variant.height}` : variant.label;
  return [resolution, frameRate].filter(Boolean).join(' · ');
}

export function VodDownloadQualities({
  variants,
  selectedId,
  disabled,
  onSelect,
}: VodDownloadQualitiesProps): React.JSX.Element {
  return (
    <div className="zenx-vod-downloader-group">
      <span>Quality</span>
      <div className="zenx-vod-downloader-qualities">
        {variants.length ? (
          variants.map((variant) => (
            <button
              key={variant.id}
              className={variant.id === selectedId ? 'selected' : ''}
              aria-pressed={variant.id === selectedId}
              disabled={disabled}
              onClick={() => onSelect(variant.id)}
            >
              <span>{variant.label}</span>
              <span className="zenx-vod-downloader-quality-detail">{getVariantDetail(variant)}</span>
            </button>
          ))
        ) : (
          <div className="zenx-vod-downloader-loading">Loading source qualities…</div>
        )}
      </div>
    </div>
  );
}
