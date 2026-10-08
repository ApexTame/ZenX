import { useEffect, useRef, useState } from 'react';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { log } from '~/lib/logger';
import { refreshStream } from '~/modules/refresh-stream/refreshStream';
import { isRefreshingStream, streamRefreshes } from '~/modules/refresh-stream/refreshStreamState';

export function useRefreshStream(host: HTMLElement, signal: AbortSignal) {
  const [status, setStatus] = useState<'idle' | 'refreshing' | 'failed'>(() => {
    const video = getPlayerVideo(host);
    return video && isRefreshingStream(video) ? 'refreshing' : 'idle';
  });
  const pending = useRef<Promise<void> | null>(null);
  const view = useRef({ active: true });

  useEffect(() => {
    const current = { active: true };
    view.current = current;
    const video = getPlayerVideo(host);
    const request = video && streamRefreshes.get(video);
    if (request) {
      pending.current = request;
      void request.then(
        () => {
          if (current.active && !signal.aborted) setStatus('idle');
          if (pending.current === request) pending.current = null;
        },
        () => {
          if (current.active && !signal.aborted) setStatus('failed');
          if (pending.current === request) pending.current = null;
        },
      );
    }
    return (): void => {
      current.active = false;
      pending.current = null;
    };
  }, [host, signal]);

  const refresh = async (): Promise<void> => {
    if (pending.current || signal.aborted) return;
    const current = view.current;
    const request = refreshStream(host, signal);
    pending.current = request;
    setStatus('refreshing');
    try {
      await request;
      if (current.active && !signal.aborted) setStatus('idle');
    } catch (error) {
      if (!signal.aborted) {
        if (current.active) setStatus('failed');
        log.warn('Stream refresh failed', error);
      }
    } finally {
      if (pending.current === request) pending.current = null;
    }
  };

  return { status, refresh };
}
