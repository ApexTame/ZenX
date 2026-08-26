import { getKickRoute } from '~/common/playback';
import {
  formatVodResumeLabel,
  getVodIdFromUrl,
  getVodProgressPercent,
  getVodResumeTime,
  VodProgressMaxAge,
} from '~/common/vodProgress';
import {
  deleteVodProgress,
  deleteVodProgressBefore,
  getVodProgress,
  getVodProgressEntries,
  saveVodProgress,
} from '~/db/vodProgress';
import type { VodProgressRecord } from '~/types/vod';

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
  time.textContent = formatVodResumeLabel(progress.seconds);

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

  const renderCards = (): void => {
    for (const link of pageDocument.querySelectorAll<HTMLAnchorElement>('a[href*="/videos/"]')) {
      const videoId = getVodIdFromUrl(link.href, pageWindow.location.origin);
      const progress = videoId ? progressById.get(videoId) : undefined;
      if (progress) renderVodCard(pageDocument, link, progress);
      else clearVodCard(link);
    }
  };

  const schedule = (): void => {
    if (animationFrame) return;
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
  };

  const progressCutoff = Date.now() - VodProgressMaxAge;
  void Promise.all([getVodProgressEntries(progressCutoff), deleteVodProgressBefore(progressCutoff)]).then(
    ([entries]): void => {
      entries.forEach((progress) => progressById.set(progress.videoId, progress));
      schedule();
    },
  );

  synchronize();
  const observer = new pageWindow.MutationObserver(schedule);
  observer.observe(pageDocument.body ?? pageDocument.documentElement, { childList: true, subtree: true });
  pageWindow.addEventListener('popstate', schedule);

  return (): void => {
    request += 1;
    observer.disconnect();
    pageWindow.removeEventListener('popstate', schedule);
    detachVideo?.();
    if (animationFrame) pageWindow.cancelAnimationFrame(animationFrame);
    pageDocument.querySelectorAll<HTMLAnchorElement>('a[href*="/videos/"]').forEach(clearVodCard);
  };
}
