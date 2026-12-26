import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

export interface DraggablePosition {
  x: number;
  y: number;
}

interface DragState {
  moved: boolean;
  pointerId: number;
  handle: HTMLElement;
  pointerX: number;
  pointerY: number;
  originX: number;
  originY: number;
  maximumX: number;
  maximumY: number;
  x: number;
  y: number;
}

interface DraggableOptions {
  initialPosition?: DraggablePosition;
  keepInViewport?: boolean;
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
  keepInViewport = false,
  viewportPadding,
  closeOnOutside,
  onClose,
  outsideSelector,
}: DraggableOptions): DraggableController {
  const [position, setPosition] = useState(initialPosition);
  const element = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const close = useEffectEvent(onClose);

  useEffect(() => {
    let frame = 0;
    const paint = (): void => {
      frame = 0;
      const current = drag.current;
      const card = element.current;
      if (!current || !card) return;
      card.style.transform = `translate3d(${current.x}px, ${current.y}px, 0)`;
    };
    const move = (event: PointerEvent): void => {
      const current = drag.current;
      const card = element.current;
      if (!current || current.pointerId !== event.pointerId || !card) return;
      if (!current.moved) {
        if (Math.hypot(event.clientX - current.pointerX, event.clientY - current.pointerY) < 3) return;
        current.moved = true;
        // Promote to a GPU transform layer only while actively dragging so idle text keeps native subpixel rendering.
        card.style.inset = 'auto';
        card.style.margin = '0';
        card.style.left = '0px';
        card.style.top = '0px';
        card.style.willChange = 'transform';
        card.style.transform = `translate3d(${current.x}px, ${current.y}px, 0)`;
      }
      const requestedX = current.originX + event.clientX - current.pointerX;
      const requestedY = current.originY + event.clientY - current.pointerY;
      const nextX = Math.round(Math.min(Math.max(requestedX, viewportPadding), current.maximumX));
      const nextY = Math.round(Math.min(Math.max(requestedY, viewportPadding), current.maximumY));
      if (nextX === current.x && nextY === current.y) return;
      current.x = nextX;
      current.y = nextY;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const stop = (event?: PointerEvent): void => {
      const current = drag.current;
      if (!current || (event && current.pointerId !== event.pointerId)) return;
      cancelAnimationFrame(frame);
      frame = 0;
      try {
        if (current.handle.hasPointerCapture(current.pointerId)) {
          current.handle.releasePointerCapture(current.pointerId);
        }
      } catch {
        // Synthetic pointer events do not hold native pointer capture.
      }
      if (current.moved) {
        if (element.current) {
          element.current.style.willChange = '';
          element.current.style.transform = '';
          element.current.style.inset = '';
          element.current.style.margin = '';
          element.current.style.left = `${current.x}px`;
          element.current.style.top = `${current.y}px`;
        }
        const nextPosition = { x: current.x, y: current.y };
        setPosition((prev) => (prev && prev.x === nextPosition.x && prev.y === nextPosition.y ? prev : nextPosition));
      }
      drag.current = null;
    };
    const escape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    const outside = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node) || element.current?.contains(target)) return;
      if (outsideSelector && target instanceof Element && target.closest(outsideSelector)) return;
      if (closeOnOutside) close();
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
  }, [closeOnOutside, outsideSelector, viewportPadding]);

  const startDragging = (event: ReactPointerEvent<HTMLElement>): void => {
    const target = event.target as HTMLElement;
    const handle = event.currentTarget;
    const card = element.current;
    if (event.button !== 0 || !card || drag.current || target.closest(interactiveSelector)) return;
    const rect = card.getBoundingClientRect();
    const originX = Math.round(rect.left);
    const originY = Math.round(rect.top);
    drag.current = {
      moved: false,
      pointerId: event.pointerId,
      handle,
      pointerX: event.clientX,
      pointerY: event.clientY,
      originX,
      originY,
      maximumX: Math.max(viewportPadding, window.innerWidth - viewportPadding - rect.width),
      maximumY: Math.max(viewportPadding, window.innerHeight - viewportPadding - rect.height),
      x: originX,
      y: originY,
    };
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer events do not support native pointer capture.
    }
    event.preventDefault();
  };

  useEffect(() => {
    if (!keepInViewport || !position) return;
    const clampToViewport = (): void => {
      const card = element.current;
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const maxX = Math.max(viewportPadding, window.innerWidth - viewportPadding - rect.width);
      const maxY = Math.max(viewportPadding, window.innerHeight - viewportPadding - rect.height);
      const nextX = Math.round(Math.min(Math.max(position.x, viewportPadding), maxX));
      const nextY = Math.round(Math.min(Math.max(position.y, viewportPadding), maxY));
      if (nextX !== position.x || nextY !== position.y) setPosition({ x: nextX, y: nextY });
    };
    window.addEventListener('resize', clampToViewport);
    return (): void => window.removeEventListener('resize', clampToViewport);
  }, [keepInViewport, position, viewportPadding]);

  const style: CSSProperties = position
    ? { left: Math.round(position.x), top: Math.round(position.y) }
    : { inset: 0, margin: 'auto' };

  return {
    element,
    style,
    startDragging,
  };
}
