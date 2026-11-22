interface NativeViewerLabelProps {
  count: number;
  thumbnail: boolean;
  fontSize: string;
}

export function NativeViewerLabel({ count, thumbnail, fontSize }: NativeViewerLabelProps) {
  return (
    <span className={`zenx-native-viewer-label${thumbnail ? ' zenx-thumbnail-viewer-count' : ''}`} style={{ fontSize }}>
      {Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(count)}
    </span>
  );
}
