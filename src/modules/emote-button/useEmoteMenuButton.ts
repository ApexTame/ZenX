import { useCallback, useEffect, useState } from 'react';
import type { ChatEmote } from '~/types/emotes';
import { captureEditorSelection, getEmoteInput, insertEditorEmote } from '~/modules/emote-button/emoteEditor';

function getMenuPosition(wrapper: HTMLElement): React.CSSProperties {
  const bounds = wrapper.getBoundingClientRect();
  const width = Math.min(316, window.innerWidth - 20);

  return {
    width,
    height: Math.min(460, Math.max(260, bounds.top - 18)),
    left: Math.max(10, Math.min(bounds.right - width, window.innerWidth - width - 10)),
    bottom: window.innerHeight - bounds.top + 9,
  };
}

export function useEmoteMenuButton(wrapper: HTMLElement) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<React.CSSProperties>({});
  const close = useCallback((): void => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const updatePosition = (): void => setPosition(getMenuPosition(wrapper));
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    const closeOutside = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('.zenx-emote-menu, .zenx-emote-menu-button')) close();
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside);
    return (): void => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [close, open, wrapper]);

  const select = (emote: ChatEmote): void => {
    insertEditorEmote(emote, { input: getEmoteInput(wrapper), restoreCapturedSelection: true });
  };

  return {
    open,
    position,
    close,
    select,
    captureSelection: (): void => captureEditorSelection(getEmoteInput(wrapper)),
    toggle: (): void => setOpen((current) => !current),
  };
}
