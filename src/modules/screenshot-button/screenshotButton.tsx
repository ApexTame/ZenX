import { mountModuleControl } from '~/modules/mountModuleControl';
import { log } from '~/lib/logger';
import { captureFrame, copyScreenshot, saveScreenshot } from '~/modules/screenshot-button/screenshotCapture';
import ScreenshotControl from '~/modules/screenshot-button/ScreenshotControl';
import type { ScreenshotMode } from '~/modules/screenshot-button/ScreenshotControl';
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
  return mountModuleControl(pageDocument, {
    id: 'zenx-screenshot-button-root',
    getAnchor: (): HTMLElement | null => {
      if (!findVideo(pageDocument)) return null;
      const pictureButton = pageDocument.querySelector<HTMLElement>('[data-testid="video-player-pip"]');
      if (!pictureButton?.parentElement) return null;
      return (
        [
          pageDocument.getElementById('zenx-adaptive-speed-root'),
          pageDocument.getElementById('zenx-audio-compressor-root'),
        ].find((button) => button?.parentElement === pictureButton.parentElement) ?? pictureButton
      );
    },
    render: () => <ScreenshotControl mode={mode} onScreenshot={() => void takeScreenshot(mode, pageDocument)} />,
  });
}
