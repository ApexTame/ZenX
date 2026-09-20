const previewWidth = 304;
const previewHeight = 214;
const previewGap = 8;
const viewportPadding = 8;

export const SidebarPreviewAudioSettingId = 'sidebar-stream-preview-audio';
export const SidebarPreviewDelaySettingId = 'sidebar-stream-preview-delay';
export const DefaultSidebarPreviewDelay = 0.25;

interface PreviewAnchorRect {
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

export interface SidebarPreviewPosition {
  left: number;
  top: number;
}

export function getSidebarChannelSlug(href: string): string {
  try {
    return new URL(href, 'https://kick.com').pathname.split('/').filter(Boolean)[0] ?? '';
  } catch {
    return '';
  }
}

export function getSidebarPlayerUrl(slug: string, audioEnabled: boolean): string {
  return `https://player.kick.com/${encodeURIComponent(slug)}?muted=${String(!audioEnabled)}&autoplay=true`;
}

export function normalizeSidebarPreviewDelay(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(5, Math.max(0, value))
    : DefaultSidebarPreviewDelay;
}

export function getSidebarPreviewPosition(
  anchor: PreviewAnchorRect,
  viewportWidth: number,
  viewportHeight: number,
): SidebarPreviewPosition {
  const cardWidth = Math.min(previewWidth, Math.max(0, viewportWidth - viewportPadding * 2));
  const cardHeight = Math.min(previewHeight, Math.max(0, viewportHeight - viewportPadding * 2));
  const rightPosition = anchor.right + previewGap;
  const leftPosition = anchor.left - cardWidth - previewGap;
  const left = rightPosition + cardWidth <= viewportWidth - viewportPadding ? rightPosition : leftPosition;
  const centeredTop = anchor.top + anchor.height / 2 - cardHeight / 2;

  return {
    left: Math.max(viewportPadding, Math.min(left, viewportWidth - cardWidth - viewportPadding)),
    top: Math.max(viewportPadding, Math.min(centeredTop, viewportHeight - cardHeight - viewportPadding)),
  };
}
