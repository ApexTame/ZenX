import { VodResumeProgress } from '~/modules/vod-resume/components/VodResumeProgress';
import { getVodIdFromUrl, getVodResumeTime, VodProgressMaxAge } from '~/modules/vod-resume/vodProgress';
import { createVodProgressStore } from '~/modules/vod-resume/vodProgressStore';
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
  let activeVideo: HTMLVideoElement | null = null;
  let activeVideoId = '';
  let detachVideo: (() => void) | null = null;
  let request = 0;
  let stopped = false;

  const stopCards = watchReactComponents<Record<string, unknown>, { element: HTMLAnchorElement; videoId: string }>({
    document: pageDocument,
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
    hook: (_fiber, { element, videoId }) => {
      element.classList.add('zenx-vod-thumbnail');
      const component = mountComponent(element, <VodResumeProgress videoId={videoId} store={progressStore} />);
      return (): void => {
        component.unmount();
        element.classList.remove('zenx-vod-thumbnail');
      };
    },
  });

  const rememberProgress = (videoId: string, video: HTMLVideoElement): void => {
    const seconds = video.currentTime;
    const duration = video.duration;
    if (!Number.isFinite(seconds) || !Number.isFinite(duration) || duration <= 0) return;

    if (video.ended || seconds >= duration - 10) {
      progressStore.set(videoId, null);
      void deleteVodProgress(videoId);
      return;
    }

    if (seconds < 5) return;
    const progress = { videoId, seconds, duration, updatedAt: Date.now() };
    progressStore.set(videoId, progress);
    void saveVodProgress(progress);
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
        progressStore.set(videoId, null);
        void deleteVodProgress(videoId);
        return;
      }

      progressStore.set(videoId, progress);
      video.currentTime = resumeTime;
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
        request += 1;
        detachVideo?.();
        detachVideo = null;
      };
    },
    pageDocument,
  );

  const progressCutoff = Date.now() - VodProgressMaxAge;
  void Promise.all([getVodProgressEntries(progressCutoff), deleteVodProgressBefore(progressCutoff)]).then(
    ([entries]): void => {
      if (stopped) return;
      entries.forEach((progress) => {
        if (progressStore.get(progress.videoId) === undefined) progressStore.set(progress.videoId, progress);
      });
    },
  );

  return (): void => {
    stopped = true;
    request += 1;
    stopVideo();
    stopCards();
    progressStore.destroy();
  };
}
