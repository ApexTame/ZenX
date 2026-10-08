import { useEffect, useRef, useState } from 'react';
import { log } from '~/lib/logger';
import { refreshStream } from '~/modules/refresh-stream/refreshStream';

export function useRefreshStream(host: HTMLElement) {
  const [status, setStatus] = useState<'idle' | 'refreshing' | 'failed'>('idle');
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), [host]);

  const refresh = async (): Promise<void> => {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setStatus('refreshing');
    try {
      await refreshStream(host, controller.signal);
      if (!controller.signal.aborted) setStatus('idle');
    } catch (error) {
      if (!controller.signal.aborted) {
        setStatus('failed');
        log.warn('Stream refresh failed', error);
      }
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  };

  return { status, refresh };
}
