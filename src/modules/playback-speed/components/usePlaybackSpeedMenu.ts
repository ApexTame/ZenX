import { useRef, useState, useSyncExternalStore } from 'react';
import { usePopoverDismiss, usePopoverPosition } from '~/composables/usePopover';
import { choosePlaybackMode, readPlaybackMode, subscribePlayback } from '~/modules/playback-speed/playbackPreferences';
import type { PlaybackMode } from '~/modules/playback-speed/playbackPreferences';

function positionMenu(button: HTMLButtonElement): { left: number; top: number } {
  const bounds = button.getBoundingClientRect();
  return {
    left: Math.max(
      68,
      Math.min((button.ownerDocument.defaultView?.innerWidth ?? bounds.right) - 68, bounds.left + bounds.width / 2),
    ),
    top: bounds.top - 8,
  };
}

export function usePlaybackSpeedMenu() {
  const mode = useSyncExternalStore(subscribePlayback, readPlaybackMode, readPlaybackMode);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = (): void => setOpen(false);
  const focus = (): void => {
    close();
    trigger.current?.focus();
  };
  const position = usePopoverPosition(open, trigger, positionMenu);
  usePopoverDismiss({ open, trigger, content: menu, onDismiss: close, onEscape: focus });
  return {
    mode,
    open,
    trigger,
    menu,
    position,
    toggle: (): void => setOpen((visible) => !visible),
    select: (selection: PlaybackMode): void => {
      choosePlaybackMode(selection);
      focus();
    },
  };
}
