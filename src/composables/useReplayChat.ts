import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createReplayChat } from '~/common/chat/replayChat';
import type { ReplayChat } from '~/common/chat/replayChat';
import { findFiberParent, watchReactHost } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { getActivePlayerVideo } from '~/composables/usePlayerHost';
import { createVodReplayClock } from '~/composables/chat/vodReplayClock';
import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';

interface ReplayChatHookOptions {
  enabled: boolean;
  isVod: boolean;
  replayId: string;
  source: ReplaySource | null;
  channelId: number | null;
  historyLimit: number;
  onAppend: (messages: ChatMessage[], limit: number) => void;
  onReplace: (messages: ChatMessage[]) => void;
  onLoadingChange: (loading: boolean) => void;
  onError: (message: string) => void;
}

const emptyClock = [] as const;
const getEmptyClock = () => emptyClock;
const subscribeEmptyClock = () => () => undefined;

export function useReplayChat({
  enabled,
  isVod,
  replayId,
  source,
  channelId,
  historyLimit,
  onAppend,
  onReplace,
  onLoadingChange,
  onError,
}: ReplayChatHookOptions) {
  const replayRef = useRef<ReplayChat | null>(null);
  const initialLimitRef = useRef(historyLimit);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const clock = useMemo(
    () => (isVod && source && video ? createVodReplayClock(video, source.startedAt) : null),
    [isVod, source, video],
  );
  const segments = useSyncExternalStore(clock?.subscribe ?? subscribeEmptyClock, clock?.getSnapshot ?? getEmptyClock);

  const handleAppend = useEffectEvent(onAppend);
  const handleReplace = useEffectEvent(onReplace);
  const handleLoadingChange = useEffectEvent(onLoadingChange);
  const handleError = useEffectEvent(onError);

  const loadPrevious = useCallback(async (): Promise<void> => {
    await replayRef.current?.loadPrevious();
  }, []);

  // Discover the player immediately on VOD/clip routes in parallel with channel loading.
  useEffect(() => {
    if (!enabled) return;
    const videos = new Map<ReactFiber, HTMLVideoElement>();
    const select = (): void => {
      if (videos.size <= 1) {
        setVideo(videos.values().next().value ?? null);
        return;
      }
      const matching: HTMLVideoElement[] = [];
      for (const [fiber, candidate] of videos) {
        const owner = findFiberParent<Record<string, unknown>>(
          fiber.return,
          ({ memoizedProps: props }) =>
            (isVod ? (props?.playbackVideoId ?? props?.videoId) : props?.clipId) === replayId,
          60,
        );
        if (owner) matching.push(candidate);
      }
      setVideo(getActivePlayerVideo(matching.length ? matching : videos.values()));
    };
    return watchReactHost(
      (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
      (host, fiber) => {
        if (!(host instanceof HTMLVideoElement)) return () => undefined;
        videos.set(fiber, host);
        select();
        return (): void => {
          videos.delete(fiber);
          select();
        };
      },
      { id: 'video-player' },
    );
  }, [enabled, isVod, replayId]);

  useEffect(() => {
    initialLimitRef.current = historyLimit;
    replayRef.current?.setHistoryLimit(historyLimit);
  }, [historyLimit]);

  useEffect(() => {
    if (!source || !channelId || !video) return;

    clock?.connect();
    const stopWatchingClock = clock?.watch();
    const replay = createReplayChat({
      source,
      channelId,
      getClockOffsetMs: clock?.offset,
      historyLimit: initialLimitRef.current,
      onAppend: handleAppend,
      onReplace: handleReplace,
      onLoadingChange: handleLoadingChange,
      onError: handleError,
    });
    replayRef.current = replay;

    let frame = 0;
    const stopLoop = (): void => {
      if (!frame) return;
      window.cancelAnimationFrame(frame);
      frame = 0;
    };

    const shouldRunLoop = (): boolean => !video.paused && !video.ended && document.visibilityState === 'visible';

    const step = (): void => {
      frame = 0;
      if (!shouldRunLoop()) return;
      replay.tick(video.currentTime, video.playbackRate, video.duration);
      frame = window.requestAnimationFrame(step);
    };

    const syncLoop = (): void => {
      if (shouldRunLoop()) {
        if (!frame) frame = window.requestAnimationFrame(step);
      } else {
        stopLoop();
      }
    };

    const handleSeeking = (): void => {
      clock?.seeking();
      replay.seek(video.currentTime, true, video.duration);
    };
    const handleSeeked = (): void => {
      clock?.sample();
      replay.seek(video.currentTime, false, video.duration);
      syncLoop();
    };
    const handleTick = (): void => {
      clock?.sample();
      replay.tick(video.currentTime, video.playbackRate, video.duration);
      syncLoop();
    };
    const handleVisibility = (): void => {
      if (document.visibilityState === 'visible') replay.tick(video.currentTime, video.playbackRate, video.duration);
      syncLoop();
    };

    if (clock) {
      video.addEventListener('loadedmetadata', clock.connect);
      video.addEventListener('playing', clock.connect);
    }
    video.addEventListener('seeking', handleSeeking, { passive: true });
    video.addEventListener('seeked', handleSeeked, { passive: true });
    video.addEventListener('timeupdate', handleTick, { passive: true });
    video.addEventListener('play', handleTick, { passive: true });
    video.addEventListener('playing', handleTick, { passive: true });
    video.addEventListener('pause', syncLoop, { passive: true });
    video.addEventListener('ended', syncLoop, { passive: true });
    video.addEventListener('ratechange', handleTick, { passive: true });
    video.addEventListener('loadedmetadata', handleTick, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    replay.seek(video.currentTime, false, video.duration);
    syncLoop();

    return (): void => {
      stopLoop();
      stopWatchingClock?.();
      replayRef.current = null;
      replay.dispose();
      if (clock) {
        video.removeEventListener('loadedmetadata', clock.connect);
        video.removeEventListener('playing', clock.connect);
      }
      video.removeEventListener('seeking', handleSeeking);
      video.removeEventListener('seeked', handleSeeked);
      video.removeEventListener('timeupdate', handleTick);
      video.removeEventListener('play', handleTick);
      video.removeEventListener('playing', handleTick);
      video.removeEventListener('pause', syncLoop);
      video.removeEventListener('ended', syncLoop);
      video.removeEventListener('ratechange', handleTick);
      video.removeEventListener('loadedmetadata', handleTick);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [channelId, clock, source, video]);

  return { loadPrevious, video, clock: segments };
}
