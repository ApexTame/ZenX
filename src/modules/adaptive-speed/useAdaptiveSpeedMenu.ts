import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { adaptiveSpeed, formatAdaptiveSpeed, updateAdaptiveSpeedMode } from '~/modules/adaptive-speed/adaptiveSpeed';
import type { AdaptiveSpeedMode } from '~/modules/adaptive-speed/adaptiveSpeed';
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

export function useAdaptiveSpeedMenu() {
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

  return {
    mode,
    buttonRef,
    menuRef,
    open,
    position,
    label,
    selectMode,
    toggle: (): void => setOpen((current) => !current),
  };
}
