import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

interface TrackpadWheelEvent {
  deltaX: number;
  deltaY: number;
  shiftKey: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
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
  const trackpadHandler = useRef<(event: TrackpadWheelEvent) => void>(() => undefined);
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

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    const mouseGesture = event.button === 1;
    if (busy || !mouseGesture) return;
    clearTrackpadTimeout();
    event.preventDefault();
    event.stopPropagation();
    startX.current = event.clientX - positionRef.current;
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleTrackpadWheel = useCallback(
    (event: TrackpadWheelEvent): void => {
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
    },
    [busy, clearTrackpadTimeout, executeAction, updatePosition],
  );

  useEffect(() => {
    trackpadHandler.current = handleTrackpadWheel;
  }, [handleTrackpadWheel]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const handleWheel = (event: globalThis.WheelEvent): void => trackpadHandler.current(event);
    element.addEventListener('wheel', handleWheel, { passive: false });
    return (): void => element.removeEventListener('wheel', handleWheel);
  }, []);

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (!dragging.current) return;
    event.preventDefault();
    updatePosition(event.clientX - startX.current);
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>, execute: boolean): void => {
    if (!dragging.current) return;
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (execute) executeAction();
    else updatePosition(0);
  };

  const action = getDragToModerateAction(position, options);

  return { containerRef, position, action, options, handlePointerDown, handlePointerMove, handlePointerEnd };
}
