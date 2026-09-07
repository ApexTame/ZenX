import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import { ViewerCount } from '~/modules/show-hidden-viewer-count/ViewerCount';

const refreshInterval = 30_000;

interface SidebarCountPatch {
  children: Node[];
  title: string | null;
}

export function readViewerCount(value: unknown): number | null {
  const livestream = asRecord(asRecord(value)?.livestream);
  const count = livestream?.viewer_count;
  return typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : null;
}

export function formatSidebarViewerCount(count: number): string {
  return Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(count);
}

export function formatThumbnailViewerCount(count: number): string {
  return `${formatSidebarViewerCount(count)} watching`;
}

async function getViewerCount(channelSlug: string, signal: AbortSignal): Promise<number | null> {
  const response = await fetch(`https://kick.com/api/v1/channels/${encodeURIComponent(channelSlug)}`, {
    credentials: 'include',
    signal,
  });
  if (!response.ok) return null;
  return readViewerCount(await response.json());
}

export function showHiddenViewerCount(): () => void {
  const container = document.createElement('div');
  const root = createRoot(container);
  let activeChannel = '';
  let currentCount: number | null = null;
  let renderedCount: number | null = null;
  let controller: AbortController | null = null;
  let animationFrame = 0;
  const viewerCountRequests = new Map<string, AbortController>();
  const viewerCounts = new Map<string, number>();
  const sidebarPatches = new Map<HTMLElement, SidebarCountPatch>();
  const thumbnailCounts = new Set<HTMLElement>();

  const removeCount = (): void => {
    container.remove();
  };

  const mountCount = (): void => {
    const shareButton = document.querySelector<HTMLButtonElement>('button[aria-label="Share via"]');
    const host = shareButton?.parentElement;
    const nativeCount = host?.querySelector<HTMLElement>('[data-testid="viewer-count"]');
    if (!host || !shareButton || nativeCount || currentCount === null) {
      removeCount();
      return;
    }

    if (container.parentElement !== host) host.insertBefore(container, shareButton);
    if (renderedCount !== currentCount) {
      renderedCount = currentCount;
      root.render(createElement(ViewerCount, { count: currentCount }));
    }
  };

  const refreshCount = (channelSlug: string): void => {
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;

    void getViewerCount(channelSlug, signal)
      .then((count) => {
        if (signal.aborted || activeChannel !== channelSlug) return;
        currentCount = count;
        mountCount();
      })
      .catch(() => {
        if (signal.aborted || activeChannel !== channelSlug) return;
        currentCount = null;
        removeCount();
      });
  };

  const restoreSidebarCount = (element: HTMLElement): void => {
    const patch = sidebarPatches.get(element);
    if (!patch) return;
    element.replaceChildren(...patch.children);
    if (patch.title === null) element.removeAttribute('title');
    else element.title = patch.title;
    sidebarPatches.delete(element);
  };

  const patchSidebarCount = (element: HTMLElement, count: number): void => {
    if (!sidebarPatches.has(element)) {
      sidebarPatches.set(element, {
        children: [...element.childNodes].map((node) => node.cloneNode(true)),
        title: element.getAttribute('title'),
      });
    }
    const text = formatSidebarViewerCount(count);
    if (element.textContent !== text) element.textContent = text;
    element.title = String(count);
  };

  const refreshViewerCount = (channelSlug: string): void => {
    if (viewerCountRequests.has(channelSlug)) return;
    const request = new AbortController();
    viewerCountRequests.set(channelSlug, request);

    void getViewerCount(channelSlug, request.signal)
      .then((count) => {
        if (request.signal.aborted || count === null) return;
        viewerCounts.set(channelSlug, count);
        schedule();
      })
      .catch(() => undefined)
      .finally(() => viewerCountRequests.delete(channelSlug));
  };

  const synchronizeSidebar = (): void => {
    for (const element of [...sidebarPatches.keys()]) {
      if (!element.isConnected) sidebarPatches.delete(element);
    }

    const rows = document.querySelectorAll<HTMLAnchorElement>('#sidebar-wrapper a[href]');
    for (const row of rows) {
      const statusDot = row.querySelector<HTMLElement>('.bg-kick-voltGreen-150, .bg-green-500');
      const countElement = statusDot?.nextElementSibling;
      if (!(countElement instanceof HTMLElement)) continue;
      if (!sidebarPatches.has(countElement) && countElement.textContent.trim().toLocaleUpperCase() !== 'LIVE') continue;

      const channelSlug = row.pathname.split('/').filter(Boolean)[0] ?? '';
      if (!channelSlug) continue;
      const count = viewerCounts.get(channelSlug);
      if (count === undefined) refreshViewerCount(channelSlug);
      else patchSidebarCount(countElement, count);
    }
  };

  const synchronizeThumbnails = (): void => {
    for (const element of thumbnailCounts) {
      if (!element.isConnected) thumbnailCounts.delete(element);
    }

    const thumbnails = document.querySelectorAll<HTMLAnchorElement>('a[data-testid="media-card-thumbnail"][href]');
    for (const thumbnail of thumbnails) {
      const injectedCount = thumbnail.querySelector<HTMLElement>(':scope > .zenx-thumbnail-viewer-count');
      const children = [...thumbnail.children];
      const isLive = children.some((element) => element.textContent?.trim().toLocaleUpperCase() === 'LIVE');
      const hasNativeCount = children.some(
        (element) => element !== injectedCount && element.textContent?.trim().toLocaleLowerCase().endsWith('watching'),
      );

      if (!isLive || hasNativeCount) {
        injectedCount?.remove();
        if (injectedCount) thumbnailCounts.delete(injectedCount);
        continue;
      }

      const channelSlug = thumbnail.pathname.split('/').filter(Boolean)[0] ?? '';
      if (!channelSlug) continue;
      const count = viewerCounts.get(channelSlug);
      if (count === undefined) {
        refreshViewerCount(channelSlug);
        continue;
      }

      const element = injectedCount ?? document.createElement('div');
      if (!injectedCount) {
        element.className = 'zenx-thumbnail-viewer-count';
        thumbnail.append(element);
        thumbnailCounts.add(element);
      }
      const text = formatThumbnailViewerCount(count);
      if (element.textContent !== text) element.textContent = text;
      element.title = Intl.NumberFormat().format(count);
    }
  };

  const synchronize = (): void => {
    animationFrame = 0;
    synchronizeSidebar();
    synchronizeThumbnails();
    const route = getKickRoute(window.location.pathname, window.location.search);
    const channelSlug = route.kind === 'channel' ? route.channelSlug : '';

    if (!channelSlug) {
      activeChannel = '';
      currentCount = null;
      controller?.abort();
      removeCount();
      return;
    }

    if (channelSlug !== activeChannel) {
      activeChannel = channelSlug;
      currentCount = null;
      removeCount();
      refreshCount(channelSlug);
      return;
    }

    mountCount();
  };

  const schedule = (): void => {
    if (!animationFrame) animationFrame = window.requestAnimationFrame(synchronize);
  };

  synchronize();
  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  const interval = window.setInterval(() => {
    viewerCounts.clear();
    synchronizeSidebar();
    synchronizeThumbnails();
    if (activeChannel) refreshCount(activeChannel);
  }, refreshInterval);

  return (): void => {
    observer.disconnect();
    window.clearInterval(interval);
    if (animationFrame) window.cancelAnimationFrame(animationFrame);
    controller?.abort();
    viewerCountRequests.forEach((request) => request.abort());
    viewerCountRequests.clear();
    viewerCounts.clear();
    [...sidebarPatches.keys()].forEach(restoreSidebarCount);
    thumbnailCounts.forEach((element) => element.remove());
    thumbnailCounts.clear();
    root.unmount();
    removeCount();
  };
}
