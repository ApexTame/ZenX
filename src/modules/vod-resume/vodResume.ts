import { getKickRoute } from '~/common/kickRoute';
import {
  deleteVodProgress,
  deleteVodProgressBefore,
  getVodProgress,
  getVodProgressEntries,
  saveVodProgress,
} from '~/db/vodProgress';
import type { VodProgressRecord } from '~/types/vod';

export const VodProgressMaxAge = 28 * 24 * 60 * 60 * 1_000;

export function getVodIdFromUrl(value: string, baseUrl = 'https://kick.com'): string | null {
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

const saveInterval = 5_000;

function findVodVideo(pageDocument: Document): HTMLVideoElement | null {
  return pageDocument.querySelector<HTMLVideoElement>('video#video-player, #video-player video, video');
}

function findThumbnail(link: HTMLAnchorElement): HTMLElement | null {
  const image = link.querySelector('img');
  if (!image) return null;

  const picture = image.closest('picture');
  const wrapper = picture?.parentElement ?? image.parentElement;
  return wrapper instanceof HTMLElement ? wrapper : null;
}

function clearVodCard(link: HTMLAnchorElement): void {
  link.querySelectorAll('.zenx-vod-progress-time, .zenx-vod-progress-bar').forEach((element) => element.remove());
  link.querySelectorAll('.zenx-vod-thumbnail').forEach((element) => element.classList.remove('zenx-vod-thumbnail'));
}

function renderVodCard(pageDocument: Document, link: HTMLAnchorElement, progress: VodProgressRecord): void {
  const thumbnail = findThumbnail(link);
  if (!thumbnail) return;

  thumbnail.classList.add('zenx-vod-thumbnail');

  let time = link.querySelector<HTMLElement>('.zenx-vod-progress-time');
  if (!time) {
    time = pageDocument.createElement('span');
    time.className = 'zenx-vod-progress-time';
    thumbnail.append(time);
  }
  const label = formatVodResumeLabel(progress.seconds);
  if (time.textContent !== label) time.textContent = label;

  let bar = link.querySelector<HTMLElement>('.zenx-vod-progress-bar');
  if (!bar) {
    bar = pageDocument.createElement('span');
    bar.className = 'zenx-vod-progress-bar';
    thumbnail.append(bar);
  }
  bar.style.setProperty('--zenx-vod-progress', `${getVodProgressPercent(progress)}%`);
}

export function startVodResume(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;

  const progressById = new Map<string, VodProgressRecord>();
  let activeVideo: HTMLVideoElement | null = null;
  let activeVideoId = '';
  let detachVideo: (() => void) | null = null;
  let animationFrame = 0;
  let request = 0;
  let stopped = false;

  const renderCards = (): void => {
    for (const link of pageDocument.querySelectorAll<HTMLAnchorElement>('a[href*="/videos/"]')) {
      const videoId = getVodIdFromUrl(link.href, pageWindow.location.origin);
      const progress = videoId ? progressById.get(videoId) : undefined;
      if (progress) renderVodCard(pageDocument, link, progress);
      else clearVodCard(link);
    }
  };

  const schedule = (): void => {
    if (stopped || animationFrame) return;
    animationFrame = pageWindow.requestAnimationFrame((): void => {
      animationFrame = 0;
      synchronize();
      renderCards();
    });
  };

  const rememberProgress = (videoId: string, video: HTMLVideoElement): void => {
    const seconds = video.currentTime;
    const duration = video.duration;
    if (!Number.isFinite(seconds) || !Number.isFinite(duration) || duration <= 0) return;

    if (video.ended || seconds >= duration - 10) {
      progressById.delete(videoId);
      void deleteVodProgress(videoId);
      schedule();
      return;
    }

    if (seconds < 5) return;
    const progress = { videoId, seconds, duration, updatedAt: Date.now() };
    progressById.set(videoId, progress);
    void saveVodProgress(progress);
    schedule();
  };

  const attachVideo = (videoId: string, video: HTMLVideoElement): void => {
    if (activeVideo === video && activeVideoId === videoId) return;
    detachVideo?.();
    activeVideo = video;
    activeVideoId = videoId;
    const token = ++request;
    let lastSavedAt = 0;
    let restored = false;

    const restore = async (): Promise<void> => {
      if (restored || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
      restored = true;
      const progress = await getVodProgress(videoId);
      if (token !== request || activeVideo !== video || !progress) return;

      const resumeTime = getVodResumeTime(progress, video.duration);
      if (resumeTime === null) {
        progressById.delete(videoId);
        void deleteVodProgress(videoId);
        schedule();
        return;
      }

      progressById.set(videoId, progress);
      video.currentTime = resumeTime;
      schedule();
    };
    const save = (): void => rememberProgress(videoId, video);
    const saveThrottled = (): void => {
      const now = Date.now();
      if (now - lastSavedAt < saveInterval) return;
      lastSavedAt = now;
      save();
    };

    video.addEventListener('loadedmetadata', restore);
    video.addEventListener('timeupdate', saveThrottled);
    video.addEventListener('pause', save);
    video.addEventListener('ended', save);
    pageWindow.addEventListener('pagehide', save);
    void restore();

    detachVideo = (): void => {
      save();
      video.removeEventListener('loadedmetadata', restore);
      video.removeEventListener('timeupdate', saveThrottled);
      video.removeEventListener('pause', save);
      video.removeEventListener('ended', save);
      pageWindow.removeEventListener('pagehide', save);
      if (activeVideo === video) {
        activeVideo = null;
        activeVideoId = '';
      }
    };
  };

  const synchronize = (): void => {
    const route = getKickRoute(pageWindow.location.pathname, pageWindow.location.search, pageWindow.location.hostname);
    if (route.kind !== 'vod') {
      detachVideo?.();
      detachVideo = null;
      return;
    }

    const video = findVodVideo(pageDocument);
    if (video) attachVideo(route.videoId, video);
    else {
      detachVideo?.();
      detachVideo = null;
    }
  };

  const progressCutoff = Date.now() - VodProgressMaxAge;
  void Promise.all([getVodProgressEntries(progressCutoff), deleteVodProgressBefore(progressCutoff)]).then(
    ([entries]): void => {
      if (stopped) return;
      entries.forEach((progress) => progressById.set(progress.videoId, progress));
      schedule();
    },
  );

  synchronize();
  const observer = new pageWindow.MutationObserver(schedule);
  observer.observe(pageDocument.body ?? pageDocument.documentElement, { childList: true, subtree: true });
  pageWindow.addEventListener('popstate', schedule);

  return (): void => {
    stopped = true;
    request += 1;
    observer.disconnect();
    pageWindow.removeEventListener('popstate', schedule);
    detachVideo?.();
    if (animationFrame) pageWindow.cancelAnimationFrame(animationFrame);
    pageDocument.querySelectorAll<HTMLAnchorElement>('a[href*="/videos/"]').forEach(clearVodCard);
  };
}
