import { createPortal } from 'react-dom';
import AdaptiveSpeedIcon from '~/assets/Icons/ModuleIcons/AdaptiveSpeedIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';
import { adaptiveSpeedModes, formatAdaptiveSpeed } from '~/modules/adaptive-speed/adaptiveSpeed';
import { useAdaptiveSpeedMenu } from '~/modules/adaptive-speed/useAdaptiveSpeedMenu';
import '~/assets/Scss/modules/adaptive-speed.scss';

export default function AdaptiveSpeedButton(): React.JSX.Element {
  const { mode, buttonRef, menuRef, open, position, label, selectMode, toggle } = useAdaptiveSpeedMenu();
  return (
    <>
      <Tooltip content={label} placement="top">
        <button
          ref={buttonRef}
          id="zenx-adaptive-speed-button"
          className="zenx-adaptive-speed-button"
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
            ref={menuRef}
            className="zenx-adaptive-speed-menu"
            aria-label="Playback speed"
            style={{ left: position.left, top: position.top }}
          >
            {adaptiveSpeedModes.map((speed) => (
              <button
                key={speed}
                className={speed === mode ? 'selected' : ''}
                aria-pressed={speed === mode}
                onClick={() => selectMode(speed)}
              >
                {formatAdaptiveSpeed(speed)}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
