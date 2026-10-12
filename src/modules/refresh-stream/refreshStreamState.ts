export const streamRefreshes = new WeakMap<HTMLVideoElement, Promise<void>>();
export const streamRefreshEvent = 'zenx-stream-refresh';

export function isRefreshingStream(video: HTMLVideoElement): boolean {
  return streamRefreshes.has(video);
}
