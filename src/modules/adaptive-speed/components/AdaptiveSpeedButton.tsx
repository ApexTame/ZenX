import { createPortal } from 'react-dom';
import AdaptiveSpeedIcon from '~/assets/Icons/ModuleIcons/AdaptiveSpeedIcon';
import { Tooltip } from '~/UI/Tooltip';
import { adaptiveSpeedModes, formatAdaptiveSpeed } from '~/modules/adaptive-speed/adaptiveSpeed';
import type { AdaptiveSpeedMode } from '~/modules/adaptive-speed/adaptiveSpeed';
import { useAdaptiveSpeedMenu } from '~/modules/adaptive-speed/useAdaptiveSpeedMenu';
import '~/assets/Scss/modules/adaptive-speed.scss';

function SpeedOption({
  mode,
  selected,
  onSelect,
}: {
  mode: AdaptiveSpeedMode;
  selected: boolean;
  onSelect: (mode: AdaptiveSpeedMode) => void;
}): React.JSX.Element {
  return (
    <button type="button" className={selected ? 'selected' : ''} aria-pressed={selected} onClick={() => onSelect(mode)}>
      {formatAdaptiveSpeed(mode)}
    </button>
  );
}

export default function AdaptiveSpeedButton({ host }: { host: HTMLElement }): React.JSX.Element {
  const { mode: selectedMode, open, position, buttonRef, menuRef, selectMode, toggle, label } = useAdaptiveSpeedMenu();
  return (
    <>
      <Tooltip variant="player" placement="top" content={label}>
        <button
          type="button"
          id="zenx-adaptive-speed-button"
          className="zenx-adaptive-speed-button"
          ref={buttonRef}
          aria-label={label}
          aria-expanded={open}
          onClick={toggle}
        >
          <AdaptiveSpeedIcon />
        </button>
      </Tooltip>
      {open &&
        createPortal(
          <div
            className="zenx-adaptive-speed-menu"
            ref={menuRef}
            aria-label="Playback speed"
            style={{ left: position.left, top: position.top }}
          >
            {adaptiveSpeedModes.map((mode) => (
              <SpeedOption key={mode} mode={mode} selected={selectedMode === mode} onSelect={selectMode} />
            ))}
          </div>,
          host.parentElement ?? host.ownerDocument.body,
        )}
    </>
  );
}
