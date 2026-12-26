import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

interface ColorHueProps {
  hue: number;
  onChange: (hue: number) => void;
  onCommit: () => void;
  onCancel: () => void;
}

export function ColorHue({ hue, onChange, onCommit, onCancel }: ColorHueProps): React.JSX.Element {
  const dragRef = useRef<{ pointerId: number; bounds: DOMRect } | null>(null);

  const updateFromPointer = (event: PointerEvent<HTMLButtonElement>): void => {
    const bounds = dragRef.current?.bounds;
    if (!bounds || bounds.width <= 0) return;
    const progress = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    onChange(progress * 359);
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
    if (event.button !== 0 || !event.isPrimary || dragRef.current) return;
    dragRef.current = { pointerId: event.pointerId, bounds: event.currentTarget.getBoundingClientRect() };
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(event);
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>): void => {
    if (dragRef.current?.pointerId === event.pointerId && event.currentTarget.hasPointerCapture(event.pointerId)) {
      updateFromPointer(event);
    }
  };

  const handleCommit = (event: PointerEvent<HTMLButtonElement>): void => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.type === 'pointercancel') onCancel();
    else onCommit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowUp'
    ) {
      return;
    }

    event.preventDefault();
    const direction = event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1;
    onChange(hue + direction);
    onCommit();
  };

  return (
    <button
      type="button"
      role="slider"
      aria-label="Hue"
      aria-valuemin={0}
      aria-valuemax={359}
      aria-valuenow={Math.round(hue)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handleCommit}
      onPointerCancel={handleCommit}
      onLostPointerCapture={handleCommit}
      onKeyDown={handleKeyDown}
    >
      <span style={{ left: `${(hue / 359) * 100}%` }} />
    </button>
  );
}
