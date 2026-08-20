import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';

interface SliderProps {
  value: number;
  label: string;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  formatValue?: (value: number) => string;
  onPreview?: (value: number) => void;
  onChange: (value: number) => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function Slider({
  value,
  label,
  min,
  max,
  step,
  disabled,
  formatValue,
  onPreview,
  onChange,
}: SliderProps): React.JSX.Element {
  const [draftValue, setDraftValue] = useState(value);
  const [dragProgress, setDragProgress] = useState<number | null>(null);
  const draftRef = useRef(value);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (draggingRef.current) return;
    draftRef.current = value;
    setDraftValue(value);
  }, [value]);

  const updateDraft = (nextValue: number): void => {
    const next = clamp(nextValue, min, max);
    if (Object.is(next, draftRef.current)) return;
    draftRef.current = next;
    setDraftValue(next);
    onPreview?.(next);
  };

  const persistDraft = (): void => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragProgress(null);
    if (!Object.is(draftRef.current, value)) onChange(draftRef.current);
  };

  const updateFromPointer = (event: PointerEvent<HTMLButtonElement>): void => {
    if (disabled) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    const progress = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
    setDragProgress(progress * 100);
    const nextValue = min + Math.round(((max - min) * progress) / step) * step;
    updateDraft(nextValue);
  };

  const startDragging = (event: PointerEvent<HTMLButtonElement>): void => {
    if (disabled) return;
    draggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(event);
  };

  const continueDragging = (event: PointerEvent<HTMLButtonElement>): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) updateFromPointer(event);
  };

  const stopDragging = (event: PointerEvent<HTMLButtonElement>): void => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    persistDraft();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (disabled) return;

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
    const nextValue = clamp(draftRef.current + step * direction, min, max);
    updateDraft(nextValue);
    onChange(nextValue);
  };

  const valueProgress = max === min ? 0 : ((draftValue - min) / (max - min)) * 100;
  const progress = dragProgress ?? valueProgress;

  return (
    <div className="zenx-slider">
      <button
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={draftValue}
        disabled={disabled}
        onKeyDown={handleKeyDown}
        onPointerDown={startDragging}
        onPointerMove={continueDragging}
        onPointerUp={stopDragging}
        onPointerCancel={stopDragging}
        onLostPointerCapture={persistDraft}
      >
        <span className="zenx-slider-progress" style={{ width: `${progress}%` }} />
        <span className="zenx-slider-thumb" style={{ left: `${progress}%` }} />
      </button>
      <output>{formatValue?.(draftValue) ?? draftValue}</output>
    </div>
  );
}
