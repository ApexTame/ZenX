import RefreshIcon from '~/assets/Icons/ModuleIcons/RefreshIcon';
import { useRefreshStream } from '~/modules/refresh-stream/useRefreshStream';
import { Tooltip } from '~/UI/Tooltip';

export default function RefreshStreamButton({ host }: { host: HTMLElement }): React.JSX.Element {
  const { status, refresh } = useRefreshStream(host);
  const busy = status === 'refreshing';
  const label = busy ? 'Refreshing stream' : status === 'failed' ? 'Refresh failed. Try again' : 'Refresh stream';

  return (
    <Tooltip content={label} placement="top">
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
