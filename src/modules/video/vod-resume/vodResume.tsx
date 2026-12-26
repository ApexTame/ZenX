import { VodResumeProgress } from '~/modules/video/vod-resume/components/VodResumeProgress';
import {
  getVodIdFromUrl,
  getVodResumeTime,
  isVodProgressCurrent,
  VodProgressMaxAge,
} from '~/modules/video/vod-resume/vodProgress';
import { createVodProgressStore } from '~/modules/video/vod-resume/vodProgressStore';
import { mountComponent } from '~/modules/mountComponent';
import {
  createActiveElementTracker,
  watchReactComponents,
  watchReactHost,
  findReactComponent,
} from '~/composables/UseReactHook';
import { getKickRoute } from '~/common/kickRoute';
import { vodPlayback } from '~/store/vodPlayback';
import type { VodProgressRecord } from '~/types/playback';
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
  let stopped = false;
  let detachVideo: (() => void) | undefined;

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

  const videos = createActiveElementTracker<HTMLVideoElement>((video) => {
    detachVideo?.();
    detachVideo = undefined;
    const route = getKickRoute(pageWindow.location.pathname);
    if (!video || route.kind !== 'vod') return;
    const { videoId } = route;
    const events = new AbortController();
    const { signal } = events;
    let progress: VodProgressRecord | null | undefined;
    let restored = false;
    let lastSavedAt = 0;
    let expectedDuration = 0;
    let seekDuration = 0;

    const onCurrentVod = (): boolean => {
      const current = getKickRoute(pageWindow.location.pathname);
      return current.kind === 'vod' && current.videoId === videoId;
    };
    // A pre-roll or partial manifest can report finite metadata and even fire ended.
    const ready = (): boolean => {
      const duration = video.duration;
      if (
        !onCurrentVod() ||
        video.readyState < HTMLMediaElement.HAVE_METADATA ||
        !Number.isFinite(duration) ||
        duration <= 0
      )
        return false;
      const expected = vodPlayback.getByVideoId(videoId)?.duration || expectedDuration;
      return duration + 1 >= expected;
    };
    const save = (): void => {
      if (restored && ready()) rememberProgress(videoId, video);
    };
    const restore = (): void => {
      if (signal.aborted || restored || progress === undefined || !ready()) return;
      restored = true;
      stopPlayback();
      expectedDuration = video.duration;
      if (video.seeking || (seekDuration > 0 && seekDuration + 1 >= expectedDuration)) {
        save();
        return;
      }
      if (!progress) return;

      const resumeTime = getVodResumeTime(progress, video.duration);
      if (resumeTime === null) {
        progressStore.set(videoId, null);
        deleteVodProgress(videoId);
        return;
      }

      progressStore.set(videoId, progress);
      video.currentTime = resumeTime;
    };
    const saveThrottled = (): void => {
      const now = Date.now();
      if (!restored || now - lastSavedAt < saveInterval) return;
      lastSavedAt = now;
      save();
    };

    const onSeeking = (): void => {
      if (!restored && onCurrentVod() && Number.isFinite(video.duration)) seekDuration = video.duration;
    };
    const stopPlayback = vodPlayback.subscribe(restore);
    video.addEventListener('seeking', onSeeking, { signal });
    video.addEventListener('loadedmetadata', restore, { signal });
    video.addEventListener('durationchange', restore, { signal });
    video.addEventListener('timeupdate', saveThrottled, { signal });
    video.addEventListener('pause', save, { signal });
    video.addEventListener('ended', save, { signal });
    pageWindow.addEventListener('pagehide', save, { signal });
    getVodProgress(videoId).then((record) => {
      if (signal.aborted) return;
      progress = record;
      if (record && isVodProgressCurrent(record) && Number.isFinite(record.duration))
        expectedDuration = record.duration;
      restore();
    });

    detachVideo = (): void => {
      save();
      stopPlayback();
      events.abort();
    };
  });

  const stopVideo = watchReactHost(
    (_props, fiber) =>
      fiber.type === 'video' &&
      _props.id === 'video-player' &&
      getKickRoute(pageWindow.location.pathname).kind === 'vod',
    (element) => (element instanceof HTMLVideoElement ? videos.attach(element) : (): void => undefined),
    {
      document: pageDocument,
      id: 'video-player',
      enabled: () => getKickRoute(pageWindow.location.pathname).kind === 'vod',
    },
  );

  const progressCutoff = Date.now() - VodProgressMaxAge;
  Promise.all([getVodProgressEntries(progressCutoff), deleteVodProgressBefore(progressCutoff)]).then(
    ([entries]): void => {
      if (stopped) return;
      entries.forEach((progress) => {
        if (progressStore.get(progress.videoId) === undefined) progressStore.set(progress.videoId, progress);
      });
    },
  );

  return (): void => {
    stopped = true;
    videos.dispose();
    stopVideo();
    stopCards();
    progressStore.destroy();
  };
}
