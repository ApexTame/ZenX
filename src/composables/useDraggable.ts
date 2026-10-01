import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';

export interface DraggablePosition {
  x: number;
  y: number;
}

interface DragState {
  moved: boolean;
  pointerX: number;
  pointerY: number;
  originX: number;
  originY: number;
  x: number;
  y: number;
  rect: DOMRect;
  transform: string;
  willChange: string;
}

interface DraggableOptions {
  initialPosition: DraggablePosition;
  viewportPadding: number;
  closeOnOutside: boolean;
  onClose: () => void;
  outsideSelector?: string;
  positioning?: 'layout' | 'transform';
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
  positioning = 'layout',
}: DraggableOptions): DraggableController {
  const [position, setPosition] = useState(initialPosition);
  const element = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);

  useEffect(() => {
    let frame = 0;
    const paint = (): void => {
      frame = 0;
      const current = drag.current;
      if (!current || !element.current) return;
      element.current.style.transform = `translate3d(${current.x - current.originX}px, ${current.y - current.originY}px, 0)`;
    };
    const move = (event: PointerEvent): void => {
      const current = drag.current;
      if (!current) return;
      if (!current.moved) {
        if (Math.hypot(event.clientX - current.pointerX, event.clientY - current.pointerY) < 3) return;
        current.moved = true;
        if (positioning === 'transform' && element.current) element.current.style.willChange = 'transform';
      }
      const requestedX = current.originX + event.clientX - current.pointerX;
      const requestedY = current.originY + event.clientY - current.pointerY;
      const maximumX = window.innerWidth - viewportPadding - current.rect.width;
      const maximumY = window.innerHeight - viewportPadding - current.rect.height;
      current.x = Math.min(Math.max(requestedX, viewportPadding), Math.max(viewportPadding, maximumX));
      current.y = Math.min(Math.max(requestedY, viewportPadding), Math.max(viewportPadding, maximumY));
      if (positioning === 'transform') {
        if (!frame) frame = requestAnimationFrame(paint);
      } else {
        element.current?.style.setProperty('left', `${current.x}px`);
        element.current?.style.setProperty('top', `${current.y}px`);
      }
    };
    const stop = (): void => {
      const current = drag.current;
      if (!current) return;
      cancelAnimationFrame(frame);
      frame = 0;
      drag.current = null;
      if (!current.moved) return;
      if (positioning === 'transform' && element.current) {
        element.current.style.left = `${current.x}px`;
        element.current.style.top = `${current.y}px`;
        element.current.style.transform = current.transform;
        element.current.style.willChange = current.willChange;
      }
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
      stop();
    };
  }, [closeOnOutside, onClose, outsideSelector, viewportPadding, positioning]);

  const startDragging = (event: ReactPointerEvent<HTMLElement>): void => {
    const target = event.target as HTMLElement;
    const card = element.current;
    if (event.button !== 0 || !card || drag.current || target.closest(interactiveSelector)) return;
    const rect = card.getBoundingClientRect();
    drag.current = {
      moved: false,
      pointerX: event.clientX,
      pointerY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      x: rect.left,
      y: rect.top,
      rect,
      transform: card.style.transform,
      willChange: card.style.willChange,
    };
    event.preventDefault();
  };

  return {
    element,
    style: { left: position.x, top: position.y },
    startDragging,
  };
}
