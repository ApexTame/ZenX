export function getScreenshotFileName(pathname: string, capturedAt: Date = new Date()): string {
  const channel =
    pathname
      .split('/')
      .filter(Boolean)[0]
      ?.replace(/[^a-z0-9_-]/giu, '-') ?? 'kick';
  const timestamp = capturedAt.toISOString().replace(/[:.]/gu, '-');
  return `${channel}-${timestamp}.png`;
}
