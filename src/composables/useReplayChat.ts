import { useCallback, useEffect, useRef } from 'react';
import { ReplayChat } from '~/common/chat/replayChat';
import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';

interface ReplayChatOptions {
  source: ReplaySource | null;
  channelId: number | null;
  historyLimit: number;
  onMessages: (messages: ChatMessage[]) => void;
  onError: (message: string) => void;
}

export function useReplayChat({ source, channelId, historyLimit, onMessages, onError }: ReplayChatOptions): {
  loadPrevious: () => Promise<void>;
} {
  const replayRef = useRef<ReplayChat | null>(null);
  const loadPrevious = useCallback(async (): Promise<void> => {
    await replayRef.current?.loadPrevious();
  }, []);

  useEffect(() => {
    if (!source || !channelId) return;
    const replay = new ReplayChat({ source, channelId, historyLimit, onMessages, onError });
    replayRef.current = replay;
    let video: HTMLVideoElement | null = null;

    const update = (event?: Event): void => {
      if (video) replay.update(video.currentTime, event?.type === 'seeking' || event?.type === 'seeked');
    };
    const detach = (): void => {
      video?.removeEventListener('seeking', update);
      video?.removeEventListener('seeked', update);
      video?.removeEventListener('timeupdate', update);
    };
    const bindVideo = (): void => {
      const nextVideo =
        document.querySelector<HTMLVideoElement>('video#video-player, #video-player video') ??
        document.querySelector<HTMLVideoElement>('video');
      if (!nextVideo || nextVideo === video) return;
      detach();
      video = nextVideo;
      video.addEventListener('seeking', update, { passive: true });
      video.addEventListener('seeked', update, { passive: true });
      video.addEventListener('timeupdate', update, { passive: true });
      replay.update(video.currentTime, true);
    };
    bindVideo();
    document.addEventListener('loadedmetadata', bindVideo, true);
    document.addEventListener('playing', bindVideo, true);
    return (): void => {
      replayRef.current = null;
      replay.dispose();
      detach();
      document.removeEventListener('loadedmetadata', bindVideo, true);
      document.removeEventListener('playing', bindVideo, true);
    };
  }, [channelId, historyLimit, onError, onMessages, source]);

  return { loadPrevious };
}
