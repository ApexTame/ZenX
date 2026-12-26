import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { clampVodChatWidth } from '~/modules/chat/vod-chat-resize/vodChatResize';

interface DragState {
  pointerId: number;
  direction: number;
  startWidth: number;
  startX: number;
}

interface ResizeTooltip {
  width: number;
  x: number;
  y: number;
}

function applyChatWidth(chat: HTMLElement, width: number): void {
  chat.parentElement?.style.setProperty('--chat-width', `${width}px`);
}

function getResizeDirection(chat: HTMLElement): number {
  return chat.getBoundingClientRect().left < window.innerWidth / 2 ? 1 : -1;
}

export function useVodChatResize(chat: HTMLElement, width: number, onWidthCommit: (width: number) => void) {
  const currentWidth = useRef(clampVodChatWidth(width));
  const drag = useRef<DragState | null>(null);
  const [tooltip, setTooltip] = useState<ResizeTooltip | null>(null);

  const updateWidth = useCallback(
    (nextWidth: number): void => {
      currentWidth.current = clampVodChatWidth(nextWidth);
      applyChatWidth(chat, currentWidth.current);
    },
    [chat],
  );

  const stopResizing = useCallback(
    (event: PointerEvent): void => {
      if (drag.current?.pointerId !== event.pointerId) return;
      drag.current = null;
      chat.classList.remove('zenx-vod-resizing');
      document.body.classList.remove('zenx-vod-resizing');
      setTooltip(null);
      onWidthCommit(currentWidth.current);
    },
    [chat, onWidthCommit],
  );

  useEffect((): void => {
    currentWidth.current = clampVodChatWidth(width);
  }, [width]);

  useEffect((): (() => void) => {
    const handlePointerMove = (event: PointerEvent): void => {
      const currentDrag = drag.current;
      if (!currentDrag || currentDrag.pointerId !== event.pointerId) return;
      const nextWidth = clampVodChatWidth(
        currentDrag.startWidth + (event.clientX - currentDrag.startX) * currentDrag.direction,
      );
      updateWidth(nextWidth);
      setTooltip({ width: nextWidth, x: event.clientX, y: event.clientY });
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopResizing);
    window.addEventListener('pointercancel', stopResizing);

    return (): void => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopResizing);
      window.removeEventListener('pointercancel', stopResizing);
      drag.current = null;
      chat.classList.remove('zenx-vod-resizing');
      document.body.classList.remove('zenx-vod-resizing');
    };
  }, [chat, stopResizing, updateWidth]);

  const startResizing = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0 || !event.isPrimary || drag.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    currentWidth.current = clampVodChatWidth(chat.getBoundingClientRect().width);
    drag.current = {
      pointerId: event.pointerId,
      startWidth: currentWidth.current,
      startX: event.clientX,
      direction: getResizeDirection(chat),
    };
    chat.classList.add('zenx-vod-resizing');
    document.body.classList.add('zenx-vod-resizing');
    setTooltip({ width: currentWidth.current, x: event.clientX, y: event.clientY });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    const direction = (event.key === 'ArrowRight' ? 10 : -10) * getResizeDirection(chat);
    updateWidth(currentWidth.current + direction);
    onWidthCommit(currentWidth.current);
  };

  return { tooltip, startResizing, handleKeyDown };
}
