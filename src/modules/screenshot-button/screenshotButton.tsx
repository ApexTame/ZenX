import { mountControl } from '~/modules/mountComponent';
import { log } from '~/lib/logger';
import { captureFrame, copyScreenshot, saveScreenshot } from '~/modules/screenshot-button/screenshotCapture';
import ScreenshotControl from '~/modules/screenshot-button/components/ScreenshotControl';
import type { ScreenshotMode } from '~/modules/screenshot-button/components/ScreenshotControl';
import '~/assets/Scss/modules/screenshot-button.scss';

function findVideo(pageDocument: Document): HTMLVideoElement | null {
  return pageDocument.querySelector<HTMLVideoElement>('#video-player') ?? pageDocument.querySelector('video');
}

async function takeScreenshot(mode: ScreenshotMode, pageDocument: Document): Promise<void> {
  const video = findVideo(pageDocument);
  if (!video) return;

  try {
    const screenshot = await captureFrame(video);
    if (mode === 'save' || mode === 'copy-save') saveScreenshot(screenshot, pageDocument);
    if (mode === 'copy' || mode === 'copy-save') await copyScreenshot(screenshot);
  } catch (error: unknown) {
    log.warn('Screenshot failed', error);
  }
}

export function mountScreenshotButton(mode: ScreenshotMode, pageDocument: Document = document): () => void {
  return mountControl(pageDocument, {
    id: 'screenshot',
    target: 'player',
    order: 20,
    content: <ScreenshotControl mode={mode} onScreenshot={() => void takeScreenshot(mode, pageDocument)} />,
  });
}
