import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import AdaptiveSpeedIcon from '~/assets/Icons/ModuleIcons/AdaptiveSpeedIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';
import { adaptiveSpeedModes, formatAdaptiveSpeed } from '~/common/adaptiveSpeed';
import type { AdaptiveSpeedMode } from '~/common/adaptiveSpeed';
import { adaptiveSpeed, updateAdaptiveSpeedMode } from '~/modules/adaptive-speed/adaptiveSpeed';
import '~/assets/Scss/modules/adaptive-speed.scss';

interface MenuPosition {
  left: number;
  top: number;
}

function getMenuPosition(button: HTMLButtonElement, menu: HTMLDivElement): MenuPosition {
  const bounds = button.getBoundingClientRect();
  const halfWidth = menu.offsetWidth / 2;
  return {
    left: Math.min(window.innerWidth - halfWidth - 8, Math.max(halfWidth + 8, bounds.left + bounds.width / 2)),
    top: bounds.top - 8,
  };
}

export default function AdaptiveSpeedButton(): React.JSX.Element {
  const { mode } = useSyncExternalStore(adaptiveSpeed.subscribe, adaptiveSpeed.getSnapshot, adaptiveSpeed.getSnapshot);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<MenuPosition>({ left: 0, top: 0 });
  const close = useCallback((): void => setOpen(false), []);

  useLayoutEffect(() => {
    if (open && buttonRef.current && menuRef.current) {
      setPosition(getMenuPosition(buttonRef.current, menuRef.current));
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handlePointer = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('#zenx-adaptive-speed-button, .zenx-adaptive-speed-menu')) close();
    };
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };

    document.addEventListener('pointerdown', handlePointer, true);
    document.addEventListener('keydown', handleKey, true);
    window.addEventListener('resize', close);
    document.addEventListener('scroll', close, true);
    return (): void => {
      document.removeEventListener('pointerdown', handlePointer, true);
      document.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('scroll', close, true);
    };
  }, [close, open]);

  const selectMode = (nextMode: AdaptiveSpeedMode): void => {
    updateAdaptiveSpeedMode(nextMode);
    close();
    buttonRef.current?.focus();
  };
  const label = `Speed: ${formatAdaptiveSpeed(mode)}`;

  return (
    <>
      <Tooltip content={label} placement="top">
        <button
          ref={buttonRef}
          id="zenx-adaptive-speed-button"
          className="zenx-adaptive-speed-button"
          aria-label={label}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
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
