import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  clampVodChatWidth,
  getDraggedVodChatWidth,
  VodChatWidthMax,
  VodChatWidthMin,
} from '~/modules/vod-chat-resize/vodChatResize';

interface VodChatResizeHandleProps {
  chat: HTMLElement;
  width: number;
  onWidthCommit: (width: number) => void;
}

interface DragState {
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

export function VodChatResizeHandle({ chat, width, onWidthCommit }: VodChatResizeHandleProps): React.JSX.Element {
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

  const stopResizing = useCallback((): void => {
    if (!drag.current) return;
    drag.current = null;
    chat.classList.remove('zenx-vod-chat-resizing');
    document.body.classList.remove('zenx-vod-chat-resizing');
    setTooltip(null);
    onWidthCommit(currentWidth.current);
  }, [chat, onWidthCommit]);

  useEffect((): void => updateWidth(width), [updateWidth, width]);

  useEffect((): (() => void) => {
    const handlePointerMove = (event: PointerEvent): void => {
      const currentDrag = drag.current;
      if (!currentDrag) return;
      const nextWidth = getDraggedVodChatWidth(currentDrag.startWidth, currentDrag.startX, event.clientX);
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
      chat.classList.remove('zenx-vod-chat-resizing');
      document.body.classList.remove('zenx-vod-chat-resizing');
    };
  }, [chat, stopResizing, updateWidth]);

  const startResizing = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    currentWidth.current = clampVodChatWidth(chat.getBoundingClientRect().width);
    drag.current = { startWidth: currentWidth.current, startX: event.clientX };
    chat.classList.add('zenx-vod-chat-resizing');
    document.body.classList.add('zenx-vod-chat-resizing');
    setTooltip({ width: currentWidth.current, x: event.clientX, y: event.clientY });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const direction = event.key === 'ArrowLeft' ? 10 : -10;
    updateWidth(currentWidth.current + direction);
    onWidthCommit(currentWidth.current);
  };

  return (
    <>
      <div
        className={`zenx-vod-chat-resize-handle${tooltip ? ' zenx-vod-chat-resize-active' : ''}`}
        aria-label="Resize chatroom"
        aria-valuemax={VodChatWidthMax}
        aria-valuemin={VodChatWidthMin}
        aria-valuenow={tooltip?.width ?? width}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onPointerDown={startResizing}
      />
      {tooltip &&
        createPortal(
          <div
            className="zenx-tooltip kick left zenx-vod-chat-resize-tooltip"
            style={{ left: tooltip.x, top: tooltip.y }}
          >
            <div className="zenx-tooltip-content">{tooltip.width}px</div>
          </div>,
          document.body,
        )}
    </>
  );
}
