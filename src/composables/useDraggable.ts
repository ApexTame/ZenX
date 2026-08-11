import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';

export interface DraggablePosition {
  x: number;
  y: number;
}

interface DragState {
  pointerX: number;
  pointerY: number;
  originX: number;
  originY: number;
  x: number;
  y: number;
  rect: DOMRect;
}

interface DraggableOptions {
  initialPosition: DraggablePosition;
  viewportPadding: number;
  closeOnOutside: boolean;
  onClose: () => void;
  outsideSelector?: string;
}

interface DraggableController {
  element: RefObject<HTMLDivElement | null>;
  style: CSSProperties;
  startDragging: (event: ReactPointerEvent<HTMLElement>) => void;
}

const interactiveSelector = 'button, input, select, textarea, a';

export function useDraggable({
  initialPosition,
  viewportPadding,
  closeOnOutside,
  onClose,
  outsideSelector,
}: DraggableOptions): DraggableController {
  const [position, setPosition] = useState(initialPosition);
  const element = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);

  useEffect(() => {
    const move = (event: PointerEvent): void => {
      const current = drag.current;
      if (!current) return;
      const requestedX = current.originX + event.clientX - current.pointerX;
      const requestedY = current.originY + event.clientY - current.pointerY;
      const maximumX = window.innerWidth - viewportPadding - current.rect.width;
      const maximumY = window.innerHeight - viewportPadding - current.rect.height;
      current.x = Math.min(Math.max(requestedX, viewportPadding), Math.max(viewportPadding, maximumX));
      current.y = Math.min(Math.max(requestedY, viewportPadding), Math.max(viewportPadding, maximumY));
      element.current?.style.setProperty('left', `${current.x}px`);
      element.current?.style.setProperty('top', `${current.y}px`);
    };
    const stop = (): void => {
      const current = drag.current;
      if (!current) return;
      drag.current = null;
      setPosition({ x: current.x, y: current.y });
    };
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    const outside = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node) || element.current?.contains(target)) return;
      if (outsideSelector && target instanceof Element && target.closest(outsideSelector)) return;
      if (closeOnOutside) onClose();
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', escape);
    const outsideFrame = requestAnimationFrame(() => document.addEventListener('pointerdown', outside));
    return (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', outside);
      cancelAnimationFrame(outsideFrame);
    };
  }, [closeOnOutside, onClose, outsideSelector, viewportPadding]);

  const startDragging = (event: ReactPointerEvent<HTMLElement>): void => {
    const target = event.target as HTMLElement;
    const card = element.current;
    if (event.button !== 0 || !card || target.closest(interactiveSelector)) return;
    const rect = card.getBoundingClientRect();
    drag.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      x: rect.left,
      y: rect.top,
      rect,
    };
    event.preventDefault();
  };

  return {
    element,
    style: { left: position.x, top: position.y },
    startDragging,
  };
}
