import { useCallback, useEffect, useState } from 'react';
import type { ChatEmote } from '~/types/emotes';
import { captureEditorSelection, getEmoteInput, insertEditorEmote } from '~/modules/chat/emote-button/emoteEditor';

function getMenuPosition(wrapper: HTMLElement): React.CSSProperties {
  const bounds = wrapper.getBoundingClientRect();
  const width = Math.min(Math.max(bounds.width, 316), 380, window.innerWidth - 20);

  return {
    width,
    height: Math.min(460, Math.max(260, bounds.top - 18)),
    left: Math.max(10, Math.min(bounds.right - width, window.innerWidth - width - 10)),
    bottom: window.innerHeight - bounds.top + 9,
  };
}

function samePosition(left: React.CSSProperties, right: React.CSSProperties): boolean {
  return (
    left.width === right.width &&
    left.height === right.height &&
    left.left === right.left &&
    left.bottom === right.bottom
  );
}

export function useEmoteMenuButton(wrapper: HTMLElement) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<React.CSSProperties>({});
  const close = useCallback((): void => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const updatePosition = (): void => {
      frame = 0;
      const next = getMenuPosition(wrapper);
      setPosition((current) => (samePosition(current, next) ? current : next));
    };
    const schedulePosition = (): void => {
      if (!frame) frame = window.requestAnimationFrame(updatePosition);
    };
    const handleScroll = (event: Event): void => {
      const target = event.target;
      // Ignore scrolling inside unrelated containers (such as the emote grid or live chat).
      if (target instanceof Node && target !== document && !target.contains(wrapper)) return;
      schedulePosition();
    };
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    const closeOutside = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('.zenx-emote-menu, .zenx-emote-menu-button')) close();
    };

    updatePosition();
    window.addEventListener('resize', schedulePosition);
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside);
    return (): void => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedulePosition);
      window.removeEventListener('scroll', handleScroll, true);
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [close, open, wrapper]);

  const select = useCallback(
    (emote: ChatEmote): void => {
      insertEditorEmote(emote, { input: getEmoteInput(wrapper), restoreCapturedSelection: true });
    },
    [wrapper],
  );

  return {
    open,
    position,
    close,
    select,
    captureSelection: (): void => captureEditorSelection(getEmoteInput(wrapper)),
    toggle: (): void => setOpen((current) => !current),
  };
}
