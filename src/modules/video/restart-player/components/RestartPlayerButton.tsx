import { useEffect, useRef, useState } from 'react';
import RefreshIcon from '~/assets/Icons/ModuleIcons/RefreshIcon';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { log } from '~/lib/logger';
import {
  getActivePlayerRestart,
  isRestartingPlayer,
  restartPlayer,
} from '~/modules/video/restart-player/restartPlayer';
import { Tooltip } from '~/UI/Tooltip';

type RestartStatus = 'idle' | 'restarting' | 'failed';

interface RestartPlayerButtonProps {
  host: HTMLElement;
  signal: AbortSignal;
}

export function RestartPlayerButton({ host, signal }: RestartPlayerButtonProps): React.JSX.Element {
  const [status, setStatus] = useState<RestartStatus>(() => {
    const video = getPlayerVideo(host);
    return video && isRestartingPlayer(video) ? 'restarting' : 'idle';
  });
  const activeRequest = useRef<Promise<void> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const video = getPlayerVideo(host);
    const existing = video && getActivePlayerRestart(video);
    if (existing) {
      activeRequest.current = existing;
      void existing.then(
        () => {
          if (mounted.current && !signal.aborted) setStatus('idle');
          if (activeRequest.current === existing) activeRequest.current = null;
        },
        () => {
          if (mounted.current && !signal.aborted) setStatus('failed');
          if (activeRequest.current === existing) activeRequest.current = null;
        },
      );
    }
    return (): void => {
      mounted.current = false;
      activeRequest.current = null;
    };
  }, [host, signal]);

  const handleRestart = async (): Promise<void> => {
    if (activeRequest.current || signal.aborted) return;
    const request = restartPlayer(host, signal);
    activeRequest.current = request;
    setStatus('restarting');
    try {
      await request;
      if (mounted.current && !signal.aborted) setStatus('idle');
    } catch (error: unknown) {
      if (!signal.aborted) {
        if (mounted.current) setStatus('failed');
        log.warn('Player restart failed', error);
      }
    } finally {
      if (activeRequest.current === request) activeRequest.current = null;
    }
  };

  const busy = status === 'restarting';
  const label = busy ? 'Restarting player' : status === 'failed' ? 'Restart failed · Try again' : 'Restart player';

  return (
    <Tooltip variant="player" content={label} placement="top">
      <button
        type="button"
        className="zenx-refresh-stream-button"
        data-restarting={busy || undefined}
        aria-label={label}
        aria-busy={busy}
        disabled={busy}
        onClick={() => void handleRestart()}
      >
        <RefreshIcon aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
