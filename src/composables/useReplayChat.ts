import { useCallback, useEffect, useRef, useState } from 'react';
import { ReplayChat } from '~/common/chat/replayChat';
import { watchReactHost } from '~/composables/UseReactHook';
import type { ChatMessage } from '~/types/chat';
import type { ReplaySource } from '~/types/playback';

interface ReplayChatOptions {
  source: ReplaySource | null;
  channelId: number | null;
  historyLimit: number;
  onMessages: (messages: ChatMessage[]) => void;
  onError: (message: string) => void;
}

export function useReplayChat({ source, channelId, historyLimit, onMessages, onError }: ReplayChatOptions) {
  const replayRef = useRef<ReplayChat | null>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const loadPrevious = useCallback(async (): Promise<void> => {
    await replayRef.current?.loadPrevious();
  }, []);
  const enabled = Boolean(source && channelId);

  useEffect(() => {
    if (!enabled) return;
    return watchReactHost(
      (props, fiber) => fiber.type === 'video' && props.id === 'video-player',
      (host) => {
        if (!(host instanceof HTMLVideoElement)) return () => undefined;
        setVideo(host);
        return (): void => setVideo((current) => (current === host ? null : current));
      },
    );
  }, [enabled]);

  useEffect(() => {
    if (!source || !channelId || !video) return;
    const replay = new ReplayChat({ source, channelId, historyLimit, onMessages, onError });
    replayRef.current = replay;
    const update = (event?: Event): void =>
      replay.update(video.currentTime, event?.type === 'seeking' || event?.type === 'seeked');
    video.addEventListener('seeking', update, { passive: true });
    video.addEventListener('seeked', update, { passive: true });
    video.addEventListener('timeupdate', update, { passive: true });
    replay.update(video.currentTime, true);
    return (): void => {
      replayRef.current = null;
      replay.dispose();
      video.removeEventListener('seeking', update);
      video.removeEventListener('seeked', update);
      video.removeEventListener('timeupdate', update);
    };
  }, [channelId, historyLimit, onError, onMessages, source, video]);
  return { loadPrevious, video };
}
