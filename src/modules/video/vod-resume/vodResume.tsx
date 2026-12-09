import { VodResumeProgress } from '~/modules/video/vod-resume/components/VodResumeProgress';
import { getVodIdFromUrl, getVodResumeTime, VodProgressMaxAge } from '~/modules/video/vod-resume/vodProgress';
import { createVodProgressStore } from '~/modules/video/vod-resume/vodProgressStore';
import { mountComponent } from '~/modules/mountComponent';
import { watchReactComponents, watchReactHost, findReactComponent } from '~/composables/UseReactHook';
import { getKickRoute } from '~/common/kickRoute';
import {
  deleteVodProgress,
  deleteVodProgressBefore,
  getVodProgress,
  getVodProgressEntries,
  saveVodProgress,
} from '~/db/vodProgress';

const saveInterval = 5_000;

export function startVodResume(pageDocument: Document = document): () => void {
  const pageWindow = pageDocument.defaultView;
  if (!pageWindow) return (): void => undefined;

  const progressStore = createVodProgressStore();
  const state = {
    video: null as HTMLVideoElement | null,
    videoId: '',
    detachVideo: null as (() => void) | null,
    request: 0,
    stopped: false,
  };

  const stopCards = watchReactComponents<Record<string, unknown>, { element: HTMLAnchorElement; videoId: string }>({
    document: pageDocument,
    filter: 'host',
    hostTag: 'a',
    identify: (fiber) => {
      if (
        fiber.type !== 'a' ||
        !(fiber.stateNode instanceof HTMLAnchorElement) ||
        typeof fiber.memoizedProps?.href !== 'string'
      )
        return null;
      const videoId = getVodIdFromUrl(fiber.memoizedProps.href);
      if (!videoId || !findReactComponent((child) => child.type === 'img', fiber)) return null;
      return { key: videoId, data: { element: fiber.stateNode, videoId } };
    },
    hook: (_fiber, { element, videoId }) =>
      mountComponent(element, <VodResumeProgress host={element} videoId={videoId} store={progressStore} />).unmount,
  });

  const rememberProgress = (videoId: string, video: HTMLVideoElement): void => {
    const seconds = video.currentTime;
    const duration = video.duration;
    if (!Number.isFinite(seconds) || !Number.isFinite(duration) || duration <= 0) return;

    if (video.ended || seconds >= duration - 10) {
      progressStore.set(videoId, null);
      deleteVodProgress(videoId);
      return;
    }

    if (seconds < 5) return;
    const progress = { videoId, seconds, duration, updatedAt: Date.now() };
    progressStore.set(videoId, progress);
    saveVodProgress(progress);
  };

  const attachVideo = (videoId: string, video: HTMLVideoElement): void => {
    if (state.video === video && state.videoId === videoId) return;
    state.detachVideo?.();
    state.video = video;
    state.videoId = videoId;
    const token = ++state.request;
    const session = { lastSavedAt: 0, restored: false };

    const restore = async (): Promise<void> => {
      if (session.restored || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
      session.restored = true;
      const progress = await getVodProgress(videoId);
      if (token !== state.request || state.video !== video || !progress) return;

      const resumeTime = getVodResumeTime(progress, video.duration);
      if (resumeTime === null) {
        progressStore.set(videoId, null);
        deleteVodProgress(videoId);
        return;
      }

      progressStore.set(videoId, progress);
      video.currentTime = resumeTime;
    };
    const save = (): void => rememberProgress(videoId, video);
    const saveThrottled = (): void => {
      const now = Date.now();
      if (now - session.lastSavedAt < saveInterval) return;
      session.lastSavedAt = now;
      save();
    };

    const events = new AbortController();
    const { signal } = events;
    video.addEventListener('loadedmetadata', restore, { signal });
    video.addEventListener('timeupdate', saveThrottled, { signal });
    video.addEventListener('pause', save, { signal });
    video.addEventListener('ended', save, { signal });
    pageWindow.addEventListener('pagehide', save, { signal });
    restore();

    state.detachVideo = (): void => {
      save();
      events.abort();
      if (state.video === video) {
        state.video = null;
        state.videoId = '';
      }
    };
  };

  const stopVideo = watchReactHost(
    (_props, fiber) =>
      fiber.type === 'video' &&
      _props.id === 'video-player' &&
      getKickRoute(pageWindow.location.pathname).kind === 'vod',
    (element) => {
      const route = getKickRoute(pageWindow.location.pathname);
      if (!(element instanceof HTMLVideoElement) || route.kind !== 'vod') return (): void => undefined;
      attachVideo(route.videoId, element);
      return (): void => {
        state.request += 1;
        state.detachVideo?.();
        state.detachVideo = null;
      };
    },
    {
      document: pageDocument,
      id: 'video-player',
      enabled: () => getKickRoute(pageWindow.location.pathname).kind === 'vod',
    },
  );

  const progressCutoff = Date.now() - VodProgressMaxAge;
  Promise.all([getVodProgressEntries(progressCutoff), deleteVodProgressBefore(progressCutoff)]).then(
    ([entries]): void => {
      if (state.stopped) return;
      entries.forEach((progress) => {
        if (progressStore.get(progress.videoId) === undefined) progressStore.set(progress.videoId, progress);
      });
    },
  );

  return (): void => {
    state.stopped = true;
    state.request += 1;
    stopVideo();
    stopCards();
    progressStore.destroy();
  };
}
