import { mountControl } from '~/modules/mountComponent';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { log } from '~/lib/logger';
import { captureFrame, copyScreenshot, saveScreenshot } from '~/modules/video/screenshot-button/screenshotCapture';
import ScreenshotControl from '~/modules/video/screenshot-button/components/ScreenshotControl';
import type { ScreenshotMode } from '~/modules/video/screenshot-button/components/ScreenshotControl';
import '~/assets/Scss/modules/screenshot-button.scss';

async function takeScreenshot(mode: ScreenshotMode, host: HTMLElement): Promise<void> {
  const video = getPlayerVideo(host);
  if (!video) return;

  try {
    const screenshot = await captureFrame(video);
    if (mode === 'save' || mode === 'copy-save') saveScreenshot(screenshot, host.ownerDocument);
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
    content: (host) => <ScreenshotControl mode={mode} onScreenshot={() => void takeScreenshot(mode, host)} />,
  });
}
