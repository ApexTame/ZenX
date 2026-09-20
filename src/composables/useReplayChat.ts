import { useCallback, useEffect, useRef } from 'react';
import { ReplayChat } from '~/common/chat/replayChat';
import { log } from '~/lib/logger';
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
const seekBackfillDelay = 300;

function mergeReplayMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const messages = new Map(current.map((message) => [message.id, message]));
  incoming.forEach((message) => messages.set(message.id, message));
  return [...messages.values()].sort((first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt));
}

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
    let previewInProgress = false;
    let queuedPreviewSeconds: number | null = null;
    let renderedMessages: ChatMessage[] = [];
    let seekCache: ChatMessage[] | null = null;
    let seekMessages: ChatMessage[] = [];

    const publish = (messages: ChatMessage[], token: number): void => {
      if (abortController.signal.aborted || token !== requestToken) return;
      const signature = messages.map((message) => message.id).join(':');
      if (signature === lastMessageSignature) return;
      lastMessageSignature = signature;
      renderedMessages = messages;
      onMessages(messages);
    };

    const publishSeekMessages = (messages: ChatMessage[], token: number): void => {
      if (abortController.signal.aborted || token !== requestToken) return;
      seekMessages = mergeReplayMessages(seekMessages, messages);
      if (!seekCache) {
        publish(seekMessages, token);
        return;
      }

      const destinationIds = new Set(seekMessages.map((message) => message.id));
      const retainedMessages = seekCache.filter((message) => !destinationIds.has(message.id));
      publish([...retainedMessages, ...seekMessages], token);
    };

    const synchronize = async (playbackSeconds: number, backfill: boolean): Promise<void> => {
      if (!video) return;
      const token = requestToken;
      if (backfill) backfillInProgress = true;

      try {
        if (backfill) log.debug('VOD chat seek requested', { playbackSeconds, channelId });
        const messages = await replay.getMessages(playbackSeconds, backfill, (page) => {
          publishSeekMessages(page, token);
        });
        if (backfill && token === requestToken && !abortController.signal.aborted) {
          log.debug('VOD chat seek history loaded', {
            playbackSeconds,
            messages: messages.length,
            latestMessageSeconds: messages.length
              ? (Date.parse(messages[messages.length - 1].createdAt) - source.startedAt) / 1_000 - source.offsetSeconds
              : null,
          });
        }
        const currentPlaybackSeconds = video.currentTime;
        publish(replay.getVisibleMessages(currentPlaybackSeconds), token);
        if (token === requestToken) {
          if (backfill) {
            seekCache = null;
            seekMessages = [];
            requestToken += 1;
          }
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
        if (!abortController.signal.aborted && token === requestToken) {
          log.warn('VOD chat history update failed', error);
          onError(error instanceof Error ? error.message : 'Could not synchronize replay chat.');
        }
      } finally {
        if (backfill) {
          backfillInProgress = false;
          if (queuedBackfillSeconds !== null) scheduleBackfill();
        }
      }
    };

    const scheduleUpdate = (): void => {
      if (!video || video.seeking || backfillInProgress) return;
      if (queuedBackfillSeconds !== null) {
        queuedBackfillSeconds = video.currentTime;
        if (!seekTimer) scheduleBackfill();
        return;
      }
      if (seekCache) {
        queuedBackfillSeconds = video.currentTime;
        if (!seekTimer) scheduleBackfill();
        return;
      }
      publish(replay.getVisibleMessages(video.currentTime), requestToken);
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
      if (queuedBackfillSeconds === null) return;
      if (backfillInProgress) return;
      const playbackSeconds = queuedBackfillSeconds;
      queuedBackfillSeconds = null;
      void synchronize(playbackSeconds, true);
    }

    function scheduleBackfill(delay = seekBackfillDelay): void {
      window.clearTimeout(seekTimer);
      seekTimer = window.setTimeout(runBackfill, delay);
    }

    async function runSeekPreview(): Promise<void> {
      if (previewInProgress || queuedPreviewSeconds === null) return;
      const playbackSeconds = queuedPreviewSeconds;
      queuedPreviewSeconds = null;
      const token = requestToken;
      previewInProgress = true;

      try {
        const messages = await replay.getSeekPreview(playbackSeconds);
        if (token !== requestToken) return;
        publishSeekMessages(messages, token);
      } catch (error) {
        if (!(error instanceof Error) || error.name !== 'AbortError') {
          log.warn('VOD chat seek preview failed', error);
        }
      } finally {
        previewInProgress = false;
        if (queuedPreviewSeconds !== null) void runSeekPreview();
      }
    }

    function queueSeekPreview(): void {
      if (!video) return;
      const playbackSeconds = video.currentTime;
      seekCache ??= renderedMessages;
      seekMessages = [];
      requestToken += 1;
      replay.cancelPendingRequests();
      queuedPreviewSeconds = playbackSeconds;
      queuedBackfillSeconds = playbackSeconds;
      void runSeekPreview();
    }

    const handleSeeking = (): void => {
      lastInterval = -1;
      window.clearTimeout(updateTimer);
      window.clearTimeout(seekTimer);
      seekTimer = 0;
      queueSeekPreview();
    };

    const handleSeeked = (): void => {
      window.clearTimeout(updateTimer);
      if (video) queuedBackfillSeconds = video.currentTime;
      scheduleBackfill();
    };

    const loadOlderMessages = async (): Promise<void> => {
      if (!video) return;
      const token = requestToken;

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
        document.querySelector<HTMLVideoElement>('video#video-player, #video-player video') ??
        document.querySelector<HTMLVideoElement>('video');
      if (!nextVideo || nextVideo === video) return;

      requestToken += 1;
      replay.cancelPendingRequests();
      lastInterval = -1;
      queuedPreviewSeconds = null;
      window.clearTimeout(updateTimer);
      video?.removeEventListener('seeking', handleSeeking);
      video?.removeEventListener('seeked', handleSeeked);
      video = nextVideo;
      seekCache = null;
      seekMessages = [];
      video.addEventListener('seeking', handleSeeking, { passive: true });
      video.addEventListener('seeked', handleSeeked, { passive: true });
      queuedBackfillSeconds = video.currentTime;
      scheduleBackfill(0);
    };

    const handleTimeUpdate = (event: Event): void => {
      bindVideo();
      if (event.target === video) scheduleUpdate();
    };

    bindVideo();
    document.addEventListener('timeupdate', handleTimeUpdate, true);
    document.addEventListener('loadedmetadata', bindVideo, true);
    document.addEventListener('playing', bindVideo, true);

    return (): void => {
      if (loadPreviousRef.current === loadOlderMessages) loadPreviousRef.current = null;
      abortController.abort();
      replay.cancelPendingRequests();
      document.removeEventListener('timeupdate', handleTimeUpdate, true);
      document.removeEventListener('loadedmetadata', bindVideo, true);
      document.removeEventListener('playing', bindVideo, true);
      window.clearTimeout(updateTimer);
      window.clearTimeout(seekTimer);
      queuedBackfillSeconds = null;
      queuedPreviewSeconds = null;
      backfillInProgress = false;
      previewInProgress = false;
      video?.removeEventListener('seeking', handleSeeking);
      video?.removeEventListener('seeked', handleSeeked);
    };
  }, [channelId, onError, onMessages, source]);

  return { loadPrevious };
}
