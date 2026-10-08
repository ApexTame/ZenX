export const streamRefreshes = new WeakMap<HTMLVideoElement, Promise<void>>();

export function isRefreshingStream(video: HTMLVideoElement): boolean {
  return streamRefreshes.has(video);
}
