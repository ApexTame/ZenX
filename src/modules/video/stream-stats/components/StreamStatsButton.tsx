import { createPortal } from 'react-dom';
import StreamStatsIcon from '~/assets/Icons/ModuleIcons/StreamStatsIcon';
import { Tooltip } from '~/UI/Tooltip';
import { useStreamStatsMenu } from '~/modules/video/stream-stats/useStreamStatsMenu';
import { StreamStatsMenu } from '~/modules/video/stream-stats/components/StreamStatsMenu';

export function StreamStatsButton({ anchor }: { anchor: HTMLButtonElement }): React.JSX.Element | null {
  const { buttonRef, open, player, toggle, close } = useStreamStatsMenu(anchor);
  if (!player) return null;
  return (
    <>
      <Tooltip content={open ? null : 'Stream stats'}>
        <button
          ref={buttonRef}
          type="button"
          className={`${anchor.className} zenx-stream-stats-button`}
          aria-label="Stream stats"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={toggle}
        >
          <StreamStatsIcon aria-hidden="true" />
        </button>
      </Tooltip>
      {open && createPortal(<StreamStatsMenu video={player.video} onClose={close} />, player.target)}
    </>
  );
}
