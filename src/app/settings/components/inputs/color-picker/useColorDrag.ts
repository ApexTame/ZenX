import { useRef } from 'react';
import type { PointerEvent } from 'react';

export function useColorDrag<T extends HTMLElement>(
  update: (event: PointerEvent<T>, bounds: DOMRect) => void,
  onCommit: () => void,
  onCancel: () => void,
) {
  const dragRef = useRef<{ pointerId: number; bounds: DOMRect } | null>(null);

  const finish = (event: PointerEvent<T>): void => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.type === 'pointercancel') onCancel();
    else onCommit();
  };

  return {
    onPointerDown(event: PointerEvent<T>): void {
      if (event.button !== 0 || !event.isPrimary || dragRef.current) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      dragRef.current = { pointerId: event.pointerId, bounds };
      event.currentTarget.setPointerCapture(event.pointerId);
      update(event, bounds);
    },
    onPointerMove(event: PointerEvent<T>): void {
      const drag = dragRef.current;
      if (drag?.pointerId === event.pointerId && event.currentTarget.hasPointerCapture(event.pointerId)) {
        update(event, drag.bounds);
      }
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish,
  };
}
