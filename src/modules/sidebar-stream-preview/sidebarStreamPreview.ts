import { asRecord } from '~/common/objects';

const previewWidth = 304;
const previewHeight = 214;
const previewGap = 8;
const viewportPadding = 8;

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

export interface SidebarLiveChannel {
  channelId: number;
  viewerCount: number;
}

export function getSidebarChannelSlug(href: string): string {
  try {
    return new URL(href, 'https://kick.com').pathname.split('/').filter(Boolean)[0] ?? '';
  } catch {
    return '';
  }
}

export function getSidebarPreviewUrl(channelId: number): string {
  return `https://web.kick.com/api/v1/channels/${channelId}/preview.mp4`;
}

export function readSidebarLiveChannel(value: unknown): SidebarLiveChannel | null {
  const channel = asRecord(value);
  const livestream = asRecord(channel?.livestream);
  const channelId = channel?.id;
  const viewerCount = livestream?.viewer_count;

  if (
    typeof channelId !== 'number' ||
    !Number.isSafeInteger(channelId) ||
    channelId <= 0 ||
    typeof viewerCount !== 'number' ||
    !Number.isSafeInteger(viewerCount) ||
    viewerCount < 0
  ) {
    return null;
  }

  return { channelId, viewerCount };
}

export function formatSidebarPreviewViewerCount(viewerCount: number): string {
  return Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(viewerCount);
}

export async function getSidebarLiveChannel(slug: string, signal: AbortSignal): Promise<SidebarLiveChannel | null> {
  const response = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`, {
    credentials: 'include',
    signal,
  });
  if (!response.ok) return null;
  return readSidebarLiveChannel(await response.json());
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
