import { useCallback, useEffect, useRef } from 'react';
import { ReplayChat } from '~/lib/replayChat';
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

    const publish = (messages: ChatMessage[], token: number): void => {
      if (abortController.signal.aborted || token !== requestToken) return;
      const signature = messages.map((message) => message.id).join(':');
      if (signature === lastMessageSignature) return;
      lastMessageSignature = signature;
      onMessages(messages);
    };

    const synchronize = async (backfill: boolean): Promise<void> => {
      if (!video) return;
      const token = ++requestToken;

      try {
        const messages = await replay.getMessages(video.currentTime, backfill);
        publish(messages, token);
      } catch (error) {
        if (!abortController.signal.aborted) {
          onError(error instanceof Error ? error.message : 'Could not synchronize replay chat.');
        }
      }
    };

    const scheduleUpdate = (): void => {
      if (!video || video.seeking) return;
      const interval = Math.floor(video.currentTime / 3);
      if (interval === lastInterval) return;
      lastInterval = interval;
      window.clearTimeout(updateTimer);
      updateTimer = window.setTimeout(() => void synchronize(false), 150);
    };

    const handleSeeking = (): void => {
      requestToken += 1;
      lastInterval = -1;
      window.clearTimeout(updateTimer);
      window.clearTimeout(seekTimer);
    };

    const handleSeeked = (): void => {
      window.clearTimeout(seekTimer);
      seekTimer = window.setTimeout(() => void synchronize(true), 50);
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
      const nextVideo = document.querySelector<HTMLVideoElement>('video');
      if (!nextVideo || nextVideo === video) return;

      video?.removeEventListener('timeupdate', scheduleUpdate);
      video?.removeEventListener('seeking', handleSeeking);
      video?.removeEventListener('seeked', handleSeeked);
      video = nextVideo;
      video.addEventListener('timeupdate', scheduleUpdate, { passive: true });
      video.addEventListener('seeking', handleSeeking, { passive: true });
      video.addEventListener('seeked', handleSeeked, { passive: true });
      void synchronize(true);
    };

    bindVideo();
    const observer = new MutationObserver(bindVideo);
    observer.observe(document.body, { childList: true, subtree: true });

    return (): void => {
      if (loadPreviousRef.current === loadOlderMessages) loadPreviousRef.current = null;
      abortController.abort();
      observer.disconnect();
      window.clearTimeout(updateTimer);
      window.clearTimeout(seekTimer);
      video?.removeEventListener('timeupdate', scheduleUpdate);
      video?.removeEventListener('seeking', handleSeeking);
      video?.removeEventListener('seeked', handleSeeked);
    };
  }, [channelId, onError, onMessages, source]);

  return { loadPrevious };
}
