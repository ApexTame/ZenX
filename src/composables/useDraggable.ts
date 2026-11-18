import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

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
    let motion: Animation | null = null;
    const paint = (): void => {
      frame = 0;
      const current = drag.current;
      const card = element.current;
      if (!current || !card) return;
      const transform = `translate3d(${current.x}px, ${current.y}px, 0)`;
      const keyframes = { transform: [transform, transform] };
      // Updating an animation avoids DOM style mutations on every drag frame.
      if (motion?.effect instanceof KeyframeEffect) {
        motion.effect.setKeyframes(keyframes);
      } else {
        motion = card.animate(keyframes, { duration: 1, fill: 'both' });
        motion.pause();
      }
    };
    const move = (event: PointerEvent): void => {
      const current = drag.current;
      if (!current) return;
      if (!current.moved) {
        if (Math.hypot(event.clientX - current.pointerX, event.clientY - current.pointerY) < 3) return;
        current.moved = true;
      }
      const requestedX = current.originX + event.clientX - current.pointerX;
      const requestedY = current.originY + event.clientY - current.pointerY;
      const maximumX = window.innerWidth - viewportPadding - current.rect.width;
      const maximumY = window.innerHeight - viewportPadding - current.rect.height;
      current.x = Math.min(Math.max(requestedX, viewportPadding), Math.max(viewportPadding, maximumX));
      current.y = Math.min(Math.max(requestedY, viewportPadding), Math.max(viewportPadding, maximumY));
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const stop = (): void => {
      const current = drag.current;
      if (!current) return;
      cancelAnimationFrame(frame);
      frame = 0;
      if (current.moved) {
        if (element.current) {
          element.current.style.transform = `translate3d(${current.x}px, ${current.y}px, 0)`;
        }
        setPosition({ x: current.x, y: current.y });
      }
      motion?.cancel();
      motion = null;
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
    };
    event.preventDefault();
  };

  const x = position ? `${position.x}px` : '50vw - 50%';
  const y = position ? `${position.y}px` : '50dvh - 50%';
  const edge = `${viewportPadding}px`;
  const transform = keepInViewport
    ? `translate3d(clamp(${edge}, ${x}, 100vw - 100% - ${edge}), clamp(${edge}, ${y}, 100dvh - 100% - ${edge}), 0)`
    : `translate3d(calc(${x}), calc(${y}), 0)`;

  return {
    element,
    style: {
      left: 0,
      top: 0,
      transform,
    },
    startDragging,
  };
}
