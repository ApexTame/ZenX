import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { adaptiveSpeed, formatAdaptiveSpeed, updateAdaptiveSpeedMode } from '~/modules/adaptive-speed/adaptiveSpeed';
import type { AdaptiveSpeedMode } from '~/modules/adaptive-speed/adaptiveSpeed';

export function useAdaptiveSpeedMenu() {
  const { mode } = useSyncExternalStore(adaptiveSpeed.subscribe, adaptiveSpeed.getSnapshot, adaptiveSpeed.getSnapshot);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const close = useCallback((): void => setOpen(false), []);

  useLayoutEffect(() => {
    const button = buttonRef.current;
    const menu = menuRef.current;
    const pageWindow = button?.ownerDocument.defaultView;
    if (!open || !button || !menu || !pageWindow) return;
    const bounds = button.getBoundingClientRect();
    const margin = menu.offsetWidth / 2 + 8;
    setPosition({
      left: Math.max(margin, Math.min(pageWindow.innerWidth - margin, bounds.left + bounds.width / 2)),
      top: bounds.top - 8,
    });
  }, [open]);

  useEffect(() => {
    const pageDocument = buttonRef.current?.ownerDocument;
    const pageWindow = pageDocument?.defaultView;
    if (!open || !pageDocument || !pageWindow) return;
    const listeners = new AbortController();
    pageDocument.addEventListener(
      'pointerdown',
      (event): void => {
        if (!(event.target instanceof Node)) return;
        if (buttonRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
        close();
      },
      { capture: true, signal: listeners.signal },
    );
    pageDocument.addEventListener(
      'keydown',
      (event): void => {
        if (event.key !== 'Escape') return;
        close();
        buttonRef.current?.focus();
      },
      { signal: listeners.signal },
    );
    pageDocument.addEventListener('scroll', close, { capture: true, passive: true, signal: listeners.signal });
    pageWindow.addEventListener('resize', close, { signal: listeners.signal });
    pageDocument.addEventListener('fullscreenchange', close, { signal: listeners.signal });
    return (): void => listeners.abort();
  }, [open, close]);

  const selectMode = (selection: AdaptiveSpeedMode): void => {
    updateAdaptiveSpeedMode(selection);
    close();
    buttonRef.current?.focus();
  };

  return {
    mode,
    open,
    position,
    buttonRef,
    menuRef,
    selectMode,
    toggle: (): void => setOpen((visible) => !visible),
    label: `Speed: ${formatAdaptiveSpeed(mode)}`,
  };
}
