import type { VodProgressRecord } from '~/types/playback';
import { getKickRoute } from '~/common/kickRoute';
export const VodProgressMaxAge = 28 * 24 * 60 * 60 * 1_000;

export function getVodIdFromUrl(value: string, baseUrl = 'https://kick.com'): string | null {
  if (!value.includes('/videos/')) return null;
  try {
    const url = new URL(value, baseUrl);
    const route = getKickRoute(url.pathname, url.search, url.hostname);
    return route.kind === 'vod' ? route.videoId : null;
  } catch {
    return null;
  }
}

export function formatVodProgress(seconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const remainingSeconds = totalSeconds % 60;
  const time = [minutes, remainingSeconds].map((part) => String(part).padStart(2, '0')).join(':');
  return hours ? `${String(hours).padStart(2, '0')}:${time}` : time;
}

export function formatVodResumeLabel(seconds: number): string {
  return `Resume ${formatVodProgress(seconds)}`;
}

export function isVodProgressCurrent(progress: VodProgressRecord, now = Date.now()): boolean {
  return now - progress.updatedAt <= VodProgressMaxAge;
}

export function getVodResumeTime(progress: VodProgressRecord, duration: number, now = Date.now()): number | null {
  if (!isVodProgressCurrent(progress, now)) return null;
  if (!Number.isFinite(duration) || duration <= 0) return null;
  if (!Number.isFinite(progress.seconds) || progress.seconds < 5 || progress.seconds >= duration - 10) return null;
  return Math.min(progress.seconds, duration);
}

export function getVodProgressPercent(progress: VodProgressRecord): number {
  if (!Number.isFinite(progress.duration) || progress.duration <= 0) return 0;
  return Math.min(100, Math.max(0, (progress.seconds / progress.duration) * 100));
}
