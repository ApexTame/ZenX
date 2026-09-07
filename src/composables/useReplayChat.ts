import { useCallback, useEffect, useRef } from 'react';
import { ReplayChat } from '~/common/chat/replayChat';
import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';

interface ReplayChatOptions {
  source: ReplaySource | null;
  channelId: number | null;
  onMessages: (messages: ChatMessage[]) => void;
  onError: (message: string) => void;
}

interface ReplayChatState {
  loadPrevious: () => Promise<void>;
}

const updateDelay = 200;
const seekSyncDelay = 0;

export function useReplayChat({ source, channelId, onMessages, onError }: ReplayChatOptions): ReplayChatState {
  const loadPreviousRef = useRef<(() => Promise<void>) | null>(null);
  const loadPrevious = useCallback(async (): Promise<void> => {
    await loadPreviousRef.current?.();
  }, []);

  useEffect(() => {
    if (!source || !channelId) return;

    const abortController = new AbortController();
    const replay = new ReplayChat(source, channelId, abortController.signal);
    let video: HTMLVideoElement | null = null;
    let updateTimer = 0;
    let seekTimer = 0;
    let requestToken = 0;
    let lastInterval = -1;
    let lastMessageSignature: string | null = null;
    let backfillInProgress = false;
    let queuedBackfillSeconds: number | null = null;

    const publish = (messages: ChatMessage[], token: number): void => {
      if (abortController.signal.aborted || token !== requestToken) return;
      const signature = messages.map((message) => message.id).join(':');
      if (signature === lastMessageSignature) return;
      lastMessageSignature = signature;
      onMessages(messages);
    };

    const synchronize = async (playbackSeconds: number, backfill: boolean): Promise<void> => {
      if (!video) return;
      const token = ++requestToken;
      if (backfill) backfillInProgress = true;

      try {
        const messages = await replay.getMessages(playbackSeconds, backfill, (page) => publish(page, token));
        publish(replay.getCachedMessages(video.currentTime) ?? messages, token);
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
        if (!abortController.signal.aborted && token === requestToken) {
          onError(error instanceof Error ? error.message : 'Could not synchronize replay chat.');
        }
      } finally {
        if (backfill) {
          backfillInProgress = false;
          if (queuedBackfillSeconds !== null) scheduleBackfill(0);
        }
      }
    };

    const scheduleUpdate = (): void => {
      if (!video || video.seeking || backfillInProgress || queuedBackfillSeconds !== null) return;
      const cached = replay.getCachedMessages(video.currentTime);
      if (cached) publish(cached, requestToken);
      const interval = Math.floor(video.currentTime / 3);
      if (interval === lastInterval) return;
      lastInterval = interval;
      window.clearTimeout(updateTimer);
      updateTimer = window.setTimeout(() => {
        if (video) void synchronize(video.currentTime, false);
      }, updateDelay);
    };

    function runBackfill(): void {
      seekTimer = 0;
      if (backfillInProgress || queuedBackfillSeconds === null) return;
      const playbackSeconds = queuedBackfillSeconds;
      queuedBackfillSeconds = null;
      void synchronize(playbackSeconds, true);
    }

    function scheduleBackfill(delay = seekSyncDelay): void {
      window.clearTimeout(seekTimer);
      seekTimer = window.setTimeout(runBackfill, delay);
    }

    const handleSeeking = (): void => {
      requestToken += 1;
      replay.cancelPendingRequests();
      lastInterval = -1;
      window.clearTimeout(updateTimer);
      window.clearTimeout(seekTimer);
      if (video) queuedBackfillSeconds = video.currentTime;
    };

    const handleSeeked = (): void => {
      window.clearTimeout(updateTimer);
      window.clearTimeout(seekTimer);
      if (video) {
        queuedBackfillSeconds = video.currentTime;
        const cached = replay.getCachedMessages(video.currentTime);
        if (cached) publish(cached, requestToken);
      }
      scheduleBackfill();
    };

    const loadOlderMessages = async (): Promise<void> => {
      if (!video) return;
      const token = ++requestToken;

      try {
        publish(await replay.getPreviousMessages(video.currentTime), token);
      } catch (error) {
        if (!abortController.signal.aborted) {
          onError(error instanceof Error ? error.message : 'Could not load earlier replay messages.');
        }
      }
    };
    loadPreviousRef.current = loadOlderMessages;

    const bindVideo = (): void => {
      const nextVideo =
        document.querySelector<HTMLVideoElement>('#video-player') ?? document.querySelector<HTMLVideoElement>('video');
      if (!nextVideo || nextVideo === video) return;

      video?.removeEventListener('timeupdate', scheduleUpdate);
      video?.removeEventListener('seeking', handleSeeking);
      video?.removeEventListener('seeked', handleSeeked);
      video = nextVideo;
      video.addEventListener('timeupdate', scheduleUpdate, { passive: true });
      video.addEventListener('seeking', handleSeeking, { passive: true });
      video.addEventListener('seeked', handleSeeked, { passive: true });
      queuedBackfillSeconds = video.currentTime;
      scheduleBackfill(0);
    };

    bindVideo();
    document.addEventListener('loadedmetadata', bindVideo, true);
    document.addEventListener('playing', bindVideo, true);

    return (): void => {
      if (loadPreviousRef.current === loadOlderMessages) loadPreviousRef.current = null;
      abortController.abort();
      replay.cancelPendingRequests();
      document.removeEventListener('loadedmetadata', bindVideo, true);
      document.removeEventListener('playing', bindVideo, true);
      window.clearTimeout(updateTimer);
      window.clearTimeout(seekTimer);
      queuedBackfillSeconds = null;
      backfillInProgress = false;
      video?.removeEventListener('timeupdate', scheduleUpdate);
      video?.removeEventListener('seeking', handleSeeking);
      video?.removeEventListener('seeked', handleSeeked);
    };
  }, [channelId, onError, onMessages, source]);

  return { loadPrevious };
}
