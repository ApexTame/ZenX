import RefreshIcon from '~/assets/Icons/ModuleIcons/RefreshIcon';
import { useRefreshStream } from '~/modules/refresh-stream/restart-button/useRefreshStream';
import { Tooltip } from '~/UI/Tooltip';

export default function RefreshStreamButton({
  host,
  signal,
}: {
  host: HTMLElement;
  signal: AbortSignal;
}): React.JSX.Element {
  const { status, refresh } = useRefreshStream(host, signal);
  const busy = status === 'refreshing';
  const label = busy ? 'Refreshing stream' : status === 'failed' ? 'Refresh failed. Try again' : 'Refresh stream';

  return (
    <Tooltip variant="player" content={label} placement="top">
      <button
        type="button"
        className="zenx-refresh-stream-button"
        aria-label={label}
        aria-busy={busy}
        disabled={busy}
        onClick={() => void refresh()}
      >
        <RefreshIcon aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
