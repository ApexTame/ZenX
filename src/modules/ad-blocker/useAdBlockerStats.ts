import { useEffect, useRef, useState } from 'react';
import { asRecord } from '~/common/objects';
import { parseAdBlockerStats } from '~/modules/ad-blocker/adBlockerConfig';
import type { AdBlockerStats } from '~/modules/ad-blocker/adBlockerConfig';

interface StatsState {
  stats: AdBlockerStats | null;
  error: string | null;
}

export function useAdBlockerStats() {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const activeRequest = useRef(requestId);
  const [state, setState] = useState<StatsState>({ stats: null, error: null });

  useEffect(() => {
    let pending = true;
    const fail = (error: string): void => {
      pending = false;
      setState({ stats: null, error });
    };
    const deadline = window.setTimeout(() => {
      if (activeRequest.current === requestId && pending) fail('Ad stats did not respond. Try again.');
    }, 8_000);
    const receive = (event: MessageEvent<unknown>): void => {
      if (event.source !== window || event.origin !== location.origin || activeRequest.current !== requestId) return;
      const reply = asRecord(event.data);
      if (reply?.type !== 'ad-stats-sync') return;
      const broadcast = reply.requestId === undefined;
      if (!broadcast && (reply.requestId !== requestId || !pending)) return;
      const stats = parseAdBlockerStats(reply.stats);
      if (broadcast && !stats) return;
      window.clearTimeout(deadline);
      pending = false;
      if (stats) {
        setState({ stats, error: null });
      } else {
        const error = typeof reply.error === 'string' ? reply.error.trim() : '';
        fail(error || 'Ad stats could not be loaded. Try again.');
      }
    };
    window.addEventListener('message', receive);
    try {
      window.postMessage({ type: 'ad-stats-read', requestId }, location.origin);
    } catch {
      window.clearTimeout(deadline);
      fail('Ad stats could not be requested. Try again.');
    }
    return (): void => {
      pending = false;
      window.clearTimeout(deadline);
      window.removeEventListener('message', receive);
    };
  }, [requestId]);

  const retry = (): void => {
    const nextRequest = crypto.randomUUID();
    activeRequest.current = nextRequest;
    setState({ stats: null, error: null });
    setRequestId(nextRequest);
  };

  return { ...state, retry };
}
