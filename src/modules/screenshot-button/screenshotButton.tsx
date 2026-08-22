import { createRoot, type Root } from 'react-dom/client';
import { log } from '~/common/logger';
import { getScreenshotFileName } from '~/common/screenshots';
import ScreenshotControl from '~/modules/screenshot-button/ScreenshotControl';
import type { ScreenshotMode } from '~/modules/screenshot-button/ScreenshotControl';
import '~/assets/Scss/modules/screenshot-button.scss';

function findVideo(pageDocument: Document): HTMLVideoElement | null {
  return pageDocument.querySelector<HTMLVideoElement>('#video-player') ?? pageDocument.querySelector('video');
}

function captureFrame(video: HTMLVideoElement): Promise<Blob> {
  const canvas = video.ownerDocument.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  if (!canvas.width || !canvas.height) return Promise.reject(new Error('The current video frame is unavailable.'));

  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return Promise.reject(new Error('Canvas rendering is unavailable.'));

  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject): void => {
    canvas.toBlob((blob): void => {
      if (blob) resolve(blob);
      else reject(new Error('The screenshot could not be encoded.'));
    }, 'image/png');
  });
}

function saveScreenshot(blob: Blob, pageDocument: Document): void {
  const url = URL.createObjectURL(blob);
  const link = pageDocument.createElement('a');
  link.download = getScreenshotFileName(pageDocument.location.pathname);
  link.href = url;
  link.click();
  pageDocument.defaultView?.setTimeout((): void => URL.revokeObjectURL(url));
}

async function copyScreenshot(blob: Blob): Promise<void> {
  if (!globalThis.ClipboardItem) throw new Error('Image copying is not supported by this browser.');
  await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
}

async function takeScreenshot(mode: ScreenshotMode): Promise<void> {
  const video = findVideo(document);
  if (!video) return;

  try {
    const screenshot = await captureFrame(video);
    if (mode === 'save' || mode === 'copy-save') saveScreenshot(screenshot, document);
    if (mode === 'copy' || mode === 'copy-save') await copyScreenshot(screenshot);
  } catch (error: unknown) {
    log.warn('Screenshot failed', error);
  }
}

export function mountScreenshotButton(mode: ScreenshotMode, pageDocument: Document = document): () => void {
  let root: Root | null = null;
  let animationFrame = 0;

  const unmount = (): void => {
    root?.unmount();
    pageDocument.getElementById('zenx-screenshot-button-root')?.remove();
    root = null;
  };

  const mount = (): void => {
    animationFrame = 0;
    const video = findVideo(pageDocument);
    const pictureButton = pageDocument.querySelector<HTMLElement>('[data-testid="video-player-pip"]');
    const parent = pictureButton?.parentElement;
    if (!video || !pictureButton || !parent) return;

    const followingButton =
      pageDocument.getElementById('zenx-adaptive-speed-root') ??
      pageDocument.getElementById('zenx-audio-compressor-root') ??
      pictureButton;
    const existing = pageDocument.getElementById('zenx-screenshot-button-root');
    if (existing?.parentElement === parent) {
      if (existing.nextElementSibling !== followingButton) parent.insertBefore(existing, followingButton);
      return;
    }

    unmount();
    existing?.remove();
    const container = pageDocument.createElement('span');
    container.id = 'zenx-screenshot-button-root';
    parent.insertBefore(container, followingButton);
    root = createRoot(container);
    root.render(<ScreenshotControl mode={mode} onScreenshot={() => void takeScreenshot(mode)} />);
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
