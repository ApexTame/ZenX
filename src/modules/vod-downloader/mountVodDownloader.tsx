import { createRoot, type Root } from 'react-dom/client';
import { getKickRoute } from '~/common/playback';
import VodDownloaderButton from '~/modules/vod-downloader/VodDownloaderButton';

export function mountVodDownloader(pageDocument: Document = document): () => void {
  let root: Root | null = null;
  let animationFrame = 0;

  const unmount = (): void => {
    root?.unmount();
    pageDocument.getElementById('zenx-vod-downloader-root')?.remove();
    root = null;
  };

  const mount = (): void => {
    animationFrame = 0;
    const route = getKickRoute(pageDocument.location.pathname, pageDocument.location.search);
    if (route.kind !== 'vod') {
      unmount();
      return;
    }

    const giftButton = pageDocument.querySelector<HTMLElement>('[data-testid="gift-sub-button"]');
    const subscribeButton = pageDocument.querySelector<HTMLElement>('[data-testid="sub-button"]');
    const parent = giftButton?.parentElement;
    if (!giftButton || !subscribeButton || !parent || subscribeButton.parentElement !== parent) return;

    const existing = pageDocument.getElementById('zenx-vod-downloader-root');
    if (existing?.parentElement === parent) {
      if (existing.nextElementSibling !== subscribeButton) parent.insertBefore(existing, subscribeButton);
      return;
    }

    unmount();
    existing?.remove();
    const container = pageDocument.createElement('span');
    container.id = 'zenx-vod-downloader-root';
    parent.insertBefore(container, subscribeButton);
    root = createRoot(container);
    root.render(<VodDownloaderButton />);
  };

  const scheduleMount = (): void => {
    if (!animationFrame) animationFrame = requestAnimationFrame(mount);
  };

  mount();
  const observer = new MutationObserver(scheduleMount);
  observer.observe(pageDocument.documentElement, { childList: true, subtree: true });

  return (): void => {
    observer.disconnect();
    if (animationFrame) cancelAnimationFrame(animationFrame);
    unmount();
  };
}
