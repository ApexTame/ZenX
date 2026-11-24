import { useSyncExternalStore } from 'react';
import StreamStatsIcon from '~/assets/Icons/ModuleIcons/StreamStatsIcon';
import { Tooltip } from '~/UI/Tooltip';
import type { StreamStatsState } from '~/modules/video/stream-stats/mountStreamStats';

interface StreamStatsControlProps {
  state: StreamStatsState;
}

export function StreamStatsControl({ state }: StreamStatsControlProps): React.JSX.Element {
  const open = useSyncExternalStore(state.subscribe, state.isOpen, state.isOpen);

  return (
    <Tooltip variant="player" content={open ? null : 'Stream stats'} placement="top">
      <button
        type="button"
        className="zenx-stream-stats-button"
        aria-label="Stream stats"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-pressed={open}
        onClick={state.toggle}
      >
        <StreamStatsIcon aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
