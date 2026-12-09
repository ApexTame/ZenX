import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import {
  dragToModerateMaximum,
  getDragToModerateAction,
  getDragToModerateOptions,
  getTrackpadDragDelta,
  type DragToModerateAction,
} from '~/modules/chat/drag-to-moderate/dragModeration';

interface DragModerationOptions {
  busy: boolean;
  banned: boolean;
  onBan: () => void;
  onDelete?: () => void;
  onTimeout: (minutes: number) => void;
  onUnban: () => void;
}

type WheelHandler = (event: WheelEvent) => void;

interface ShiftWheelController {
  handlers: Map<HTMLElement, WheelHandler>;
  wheelActive: boolean;
  stop: () => void;
}

const shiftWheelControllers = new WeakMap<Document, ShiftWheelController>();

// Attach a non-passive wheel listener only while Shift is held so normal chat scrolling stays compositor-driven.
function registerShiftWheelHandler(element: HTMLElement, handler: WheelHandler): () => void {
  const pageDocument = element.ownerDocument;
  const pageWindow = pageDocument.defaultView ?? window;
  let controller = shiftWheelControllers.get(pageDocument);

  if (!controller) {
    const handlers = new Map<HTMLElement, WheelHandler>();
    let wheelActive = false;

    const onWheel = (event: WheelEvent): void => {
      if (!event.shiftKey || !(event.target instanceof Element)) return;
      const target = event.target.closest<HTMLElement>('.zenx-drag-mod');
      if (target) handlers.get(target)?.(event);
    };

    const setWheelActive = (active: boolean): void => {
      if (wheelActive === active) return;
      wheelActive = active;
      if (active) pageDocument.addEventListener('wheel', onWheel, { capture: true, passive: false });
      else pageDocument.removeEventListener('wheel', onWheel, true);
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Shift') setWheelActive(true);
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.key === 'Shift') setWheelActive(false);
    };

    const onBlur = (): void => setWheelActive(false);

    pageDocument.addEventListener('keydown', onKeyDown, true);
    pageDocument.addEventListener('keyup', onKeyUp, true);
    pageWindow.addEventListener('blur', onBlur);

    controller = {
      handlers,
      get wheelActive(): boolean {
        return wheelActive;
      },
      stop: (): void => {
        setWheelActive(false);
        pageDocument.removeEventListener('keydown', onKeyDown, true);
        pageDocument.removeEventListener('keyup', onKeyUp, true);
        pageWindow.removeEventListener('blur', onBlur);
        shiftWheelControllers.delete(pageDocument);
      },
    };
    shiftWheelControllers.set(pageDocument, controller);
  }

  controller.handlers.set(element, handler);
  return (): void => {
    controller.handlers.delete(element);
    if (!controller.handlers.size) controller.stop();
  };
}

export function useDragToModerate({ busy, banned, onBan, onDelete, onTimeout, onUnban }: DragModerationOptions) {
  const canDelete = Boolean(onDelete);
  const options = useMemo(
    () => getDragToModerateOptions(banned).filter((option) => canDelete || option.kind !== 'delete'),
    [banned, canDelete],
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(0);
  const positionRef = useRef(0);
  const startX = useRef(0);
  const dragging = useRef(false);
  const trackpadTimeout = useRef<number | null>(null);
  const currentAction = useRef<DragToModerateAction>(getDragToModerateAction(0, options));

  const updatePosition = useCallback(
    (value: number): void => {
      const nextPosition = Math.min(dragToModerateMaximum, Math.max(0, value));
      currentAction.current = getDragToModerateAction(nextPosition, options);
      positionRef.current = nextPosition;
      setPosition(nextPosition);
    },
    [options],
  );

  const clearTrackpadTimeout = useCallback((): void => {
    if (trackpadTimeout.current === null) return;
    window.clearTimeout(trackpadTimeout.current);
    trackpadTimeout.current = null;
  }, []);

  const executeAction = useCallback((): void => {
    const action = currentAction.current;
    if (action.kind === 'delete') onDelete?.();
    if (action.kind === 'timeout') onTimeout(action.minutes);
    if (action.kind === 'ban') onBan();
    if (action.kind === 'unban') onUnban();
    updatePosition(0);
  }, [onBan, onDelete, onTimeout, onUnban, updatePosition]);

  useEffect(() => clearTrackpadTimeout, [clearTrackpadTimeout]);

  const handleWheel = useEffectEvent((event: WheelEvent): void => {
    if (busy || !event.shiftKey || dragging.current) return;
    const delta = getTrackpadDragDelta(event.deltaX, event.deltaY);
    if (delta === 0) return;
    event.preventDefault();
    event.stopPropagation();
    updatePosition(positionRef.current + delta);
    clearTrackpadTimeout();
    trackpadTimeout.current = window.setTimeout(() => {
      trackpadTimeout.current = null;
      executeAction();
    }, 220);
  });

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    return registerShiftWheelHandler(element, handleWheel);
  }, []);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (busy || event.button !== 1) return;
    clearTrackpadTimeout();
    event.preventDefault();
    event.stopPropagation();
    startX.current = event.clientX - positionRef.current;
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (!dragging.current) return;
    event.preventDefault();
    updatePosition(event.clientX - startX.current);
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>, execute: boolean): void => {
    if (!dragging.current) return;
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (execute) executeAction();
    else updatePosition(0);
  };

  const action = getDragToModerateAction(position, options);

  return { containerRef, position, action, options, handlePointerDown, handlePointerMove, handlePointerEnd };
}
