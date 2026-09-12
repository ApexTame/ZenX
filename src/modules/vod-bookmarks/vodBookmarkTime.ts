const MaximumLiveDelaySeconds = 24 * 60 * 60;

export function normalizeBookmarkTimestamp(timestamp: number, createdAt: number): number {
  const delaySeconds = (createdAt - timestamp) / 1_000;
  return Number.isFinite(delaySeconds) && delaySeconds >= -5 && delaySeconds <= MaximumLiveDelaySeconds
    ? timestamp
    : createdAt;
}

export function getBookmarkedMoment(video: HTMLVideoElement, now = Date.now()): number {
  if (!video.seekable.length) return now;

  try {
    const liveEdge = video.seekable.end(video.seekable.length - 1);
    const delaySeconds = liveEdge - video.currentTime;
    return Number.isFinite(delaySeconds) && delaySeconds >= 0 && delaySeconds <= MaximumLiveDelaySeconds
      ? now - delaySeconds * 1_000
      : now;
  } catch {
    return now;
  }
}
