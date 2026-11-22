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

export function saveScreenshot(blob: Blob, pageDocument: Document): void {
  const url = URL.createObjectURL(blob);
  const link = pageDocument.createElement('a');
  link.download = getScreenshotFileName(pageDocument.location.pathname);
  link.href = url;
  link.click();
  pageDocument.defaultView?.setTimeout((): void => URL.revokeObjectURL(url));
}

export async function copyScreenshot(blob: Blob): Promise<void> {
  if (!globalThis.ClipboardItem) throw new Error('Image copying is not supported by this browser.');
  await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
}
