import { createPortal } from 'react-dom';
import CheckIcon from '~/assets/Icons/ControlIcons/CheckIcon';
import AdaptiveSpeedIcon from '~/assets/Icons/ModuleIcons/AdaptiveSpeedIcon';
import { usePlaybackSpeedMenu } from '~/modules/playback-speed/components/usePlaybackSpeedMenu';
import { playbackLabel, playbackModes } from '~/modules/playback-speed/playbackPreferences';
import type { PlaybackMode } from '~/modules/playback-speed/playbackPreferences';
import { Tooltip } from '~/UI/Tooltip';
import '~/assets/Scss/modules/adaptive-speed.scss';

interface PlaybackOptionProps {
  mode: PlaybackMode;
  selected: boolean;
  onSelect: (mode: PlaybackMode) => void;
}

function PlaybackOption({ mode, selected, onSelect }: PlaybackOptionProps): React.JSX.Element {
  return (
    <button type="button" aria-pressed={selected} onClick={() => onSelect(mode)}>
      <span>{playbackLabel(mode)}</span>
      {selected && <CheckIcon aria-hidden="true" />}
    </button>
  );
}

export default function PlaybackSpeedButton({ host }: { host: HTMLElement }): React.JSX.Element {
  const { mode, label, menuId, open, trigger, menu, position, toggle, select } = usePlaybackSpeedMenu();

  return (
    <>
      <Tooltip variant="player" placement="top" content={label}>
        <button
          id="zenx-adaptive-speed-button"
          ref={trigger}
          type="button"
          className="zenx-adaptive-speed-button"
          aria-label={label}
          aria-expanded={open}
          aria-controls={position ? menuId : undefined}
          onClick={toggle}
        >
          <AdaptiveSpeedIcon />
        </button>
      </Tooltip>
      {position &&
        createPortal(
          <div
            id={menuId}
            ref={menu}
            role="group"
            className="zenx-adaptive-speed-menu"
            aria-label="Playback speed"
            style={position}
          >
            {playbackModes.map((option) => (
              <PlaybackOption key={option} mode={option} selected={option === mode} onSelect={select} />
            ))}
          </div>,
          host.parentElement ?? host.ownerDocument.body,
        )}
    </>
  );
}
