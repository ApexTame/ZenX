import { createPortal } from 'react-dom';
import StreamStatsIcon from '~/assets/Icons/ModuleIcons/StreamStatsIcon';
import { Tooltip } from '~/UI/Tooltip';
import { useStreamStatsMenu } from '~/modules/stream-stats/useStreamStatsMenu';
import { StreamStatsMenu } from '~/modules/stream-stats/components/StreamStatsMenu';

export function StreamStatsButton({ anchor }: { anchor: HTMLButtonElement }): React.JSX.Element {
  const { buttonRef, menuRef, open, player, toggle, close } = useStreamStatsMenu(anchor);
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
      {open &&
        player &&
        createPortal(<StreamStatsMenu menuRef={menuRef} video={player.video} onClose={close} />, player.target)}
    </>
  );
}
