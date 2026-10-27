import { useId, useRef, useState, useSyncExternalStore } from 'react';
import { usePopoverDismiss, usePopoverPosition } from '~/composables/usePopover';
import {
  choosePlaybackMode,
  playbackLabel,
  readPlaybackMode,
  subscribePlayback,
} from '~/modules/playback-speed/playbackPreferences';
import type { PlaybackMode } from '~/modules/playback-speed/playbackPreferences';

function positionMenu(button: HTMLButtonElement): { left: number; top: number } {
  const bounds = button.getBoundingClientRect();
  const viewportWidth = button.ownerDocument.defaultView?.innerWidth ?? bounds.right;
  const inset = 156 / 2 + 8;
  return {
    left: Math.max(inset, Math.min(bounds.left + bounds.width / 2, viewportWidth - inset)),
    top: bounds.top - 8,
  };
}

export function usePlaybackSpeedMenu() {
  const mode = useSyncExternalStore(subscribePlayback, readPlaybackMode, readPlaybackMode);
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const close = (restoreFocus = false): void => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  };
  const position = usePopoverPosition(open, trigger, positionMenu);
  usePopoverDismiss({ open, trigger, content: menu, onDismiss: close, onEscape: () => close(true) });

  return {
    mode,
    label: `Speed: ${playbackLabel(mode)}`,
    menuId,
    open,
    trigger,
    menu,
    position,
    toggle: (): void => setOpen((visible) => !visible),
    select: (selection: PlaybackMode): void => {
      close(true);
      choosePlaybackMode(selection);
    },
  };
}
