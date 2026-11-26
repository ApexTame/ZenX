export type ScreenshotMode = 'save' | 'copy' | 'copy-save';

const revokeUrlDelayMs = 1000;

export function getScreenshotFileName(pathname: string, capturedAt: Date = new Date()): string {
  const channel =
    pathname
      .split('/')
      .filter(Boolean)[0]
      ?.replace(/[^a-z0-9_-]/giu, '-') ?? 'kick';
  const timestamp = capturedAt.toISOString().replace(/[:.]/gu, '-');
  return `${channel}-${timestamp}.png`;
}

export function captureFrame(video: HTMLVideoElement): Promise<Blob> {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) {
    return Promise.reject(new Error('The current video frame is unavailable.'));
  }

  const canvas = video.ownerDocument.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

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

export function saveScreenshot(blob: Blob, pageDocument: Document): void {
  const url = URL.createObjectURL(blob);
  const link = pageDocument.createElement('a');
  link.download = getScreenshotFileName(pageDocument.location.pathname);
  link.href = url;
  link.rel = 'noopener';
  link.click();
  // Delay revocation so Firefox and Chromium finish initiating the blob download.
  pageDocument.defaultView?.setTimeout((): void => URL.revokeObjectURL(url), revokeUrlDelayMs);
}

export async function copyScreenshot(blob: Blob): Promise<void> {
  if (!globalThis.ClipboardItem || typeof navigator.clipboard?.write !== 'function') {
    throw new Error('Image copying is not supported by this browser.');
  }
  await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]);
}

export async function captureScreenshot(
  mode: ScreenshotMode,
  video: HTMLVideoElement,
  pageDocument: Document,
): Promise<void> {
  const screenshot = await captureFrame(video);
  if (mode === 'save' || mode === 'copy-save') saveScreenshot(screenshot, pageDocument);
  if (mode === 'copy' || mode === 'copy-save') await copyScreenshot(screenshot);
}
