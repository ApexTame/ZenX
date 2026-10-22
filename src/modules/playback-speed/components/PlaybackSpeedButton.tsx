import { createPortal } from 'react-dom';
import AdaptiveSpeedIcon from '~/assets/Icons/ModuleIcons/AdaptiveSpeedIcon';
import CheckIcon from '~/assets/Icons/ControlIcons/CheckIcon';
import { Tooltip } from '~/UI/Tooltip';
import { playbackLabel, playbackModes } from '~/modules/playback-speed/playbackPreferences';
import type { PlaybackMode } from '~/modules/playback-speed/playbackPreferences';
import { usePlaybackSpeedMenu } from '~/modules/playback-speed/components/usePlaybackSpeedMenu';
import '~/assets/Scss/modules/adaptive-speed.scss';

function PlaybackOption({
  value,
  selected,
  select,
}: {
  value: PlaybackMode;
  selected: boolean;
  select: (value: PlaybackMode) => void;
}): React.JSX.Element {
  return (
    <button type="button" aria-pressed={selected} onClick={() => select(value)}>
      <span>{playbackLabel(value)}</span>
      {selected && <CheckIcon aria-hidden="true" />}
    </button>
  );
}

export default function PlaybackSpeedButton({ host }: { host: HTMLElement }): React.JSX.Element {
  const { mode, open, trigger, menu, position, toggle, select } = usePlaybackSpeedMenu();
  const label = `Speed: ${playbackLabel(mode)}`;
  return (
    <>
      <Tooltip variant="player" placement="top" content={label}>
        <button
          id="zenx-adaptive-speed-button"
          type="button"
          className="zenx-adaptive-speed-button"
          ref={trigger}
          aria-label={label}
          aria-expanded={open}
          onClick={toggle}
        >
          <AdaptiveSpeedIcon />
        </button>
      </Tooltip>
      {open &&
        position &&
        createPortal(
          <div className="zenx-adaptive-speed-menu" ref={menu} aria-label="Playback speed" style={position}>
            {playbackModes.map((value) => (
              <PlaybackOption key={value} value={value} selected={value === mode} select={select} />
            ))}
          </div>,
          host.parentElement ?? host.ownerDocument.body,
        )}
    </>
  );
}
