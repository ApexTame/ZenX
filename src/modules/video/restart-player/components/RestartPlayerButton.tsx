import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import RefreshIcon from '~/assets/Icons/ModuleIcons/RefreshIcon';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { log } from '~/lib/logger';
import {
  getActivePlayerRestart,
  restartPlayer,
  subscribePlayerRestart,
} from '~/modules/video/restart-player/restartPlayer';
import { Tooltip } from '~/UI/Tooltip';

interface RestartPlayerButtonProps {
  host: HTMLElement;
  signal: AbortSignal;
}

export function RestartPlayerButton({ host, signal }: RestartPlayerButtonProps): React.JSX.Element {
  const video = getPlayerVideo(host);
  const subscribe = useCallback(
    (listener: () => void) => (video ? subscribePlayerRestart(video, listener) : (): void => undefined),
    [video],
  );
  const request = useSyncExternalStore(subscribe, () => video && getActivePlayerRestart(video));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!request) return;
    let current = true;
    request.then(
      () => {
        if (current) setFailed(false);
      },
      () => {
        if (current && !signal.aborted) setFailed(true);
      },
    );
    return (): void => {
      current = false;
    };
  }, [request, signal]);

  const handleRestart = async (): Promise<void> => {
    if (request || signal.aborted) return;
    setFailed(false);
    try {
      await restartPlayer(host, signal);
    } catch (error: unknown) {
      if (!signal.aborted) {
        setFailed(true);
        log.warn('Player restart failed', error);
      }
    }
  };

  const busy = Boolean(request);
  const label = busy ? 'Restarting player' : failed ? 'Restart failed · Try again' : 'Restart player';

  return (
    <Tooltip variant="player" content={label} placement="top">
      <button
        type="button"
        className="zenx-refresh-button"
        data-restarting={busy || undefined}
        aria-label={label}
        aria-busy={busy}
        disabled={busy}
        onClick={() => handleRestart()}
      >
        <RefreshIcon aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
