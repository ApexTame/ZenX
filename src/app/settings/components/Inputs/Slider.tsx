import {
  getSliderProgress,
  getSliderValueAtPosition,
  normalizeSliderValue,
} from '~/app/settings/components/Inputs/sliderValue';
import type { CSSProperties, KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useCallback, useEffect, useRef } from 'react';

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

interface SliderStyle extends CSSProperties {
  '--zenx-slider-progress': string;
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
  const sliderRef = useRef<HTMLButtonElement>(null);
  const outputRef = useRef<HTMLOutputElement>(null);
  const valueRef = useRef(normalizeSliderValue(value, min, max, step));
  const pendingValueRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const frameRef = useRef(0);
  const normalizedValue = normalizeSliderValue(value, min, max, step);

  const renderValue = useCallback(
    (nextValue: number): void => {
      valueRef.current = nextValue;
      const slider = sliderRef.current;
      if (slider) {
        const progress = getSliderProgress(nextValue, min, max) * 100;
        slider.style.setProperty('--zenx-slider-progress', `${progress}%`);
        slider.setAttribute('aria-valuenow', String(nextValue));
      }
      if (outputRef.current) outputRef.current.value = formatValue?.(nextValue) ?? String(nextValue);
    },
    [formatValue, max, min],
  );

  const flushFrame = (shouldPreview: boolean): void => {
    window.cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
    const nextValue = pendingValueRef.current;
    pendingValueRef.current = null;
    if (nextValue === null) return;
    renderValue(nextValue);
    if (shouldPreview) onPreview?.(nextValue);
  };

  const scheduleValue = (nextValue: number): void => {
    pendingValueRef.current = nextValue;
    if (frameRef.current) return;
    frameRef.current = window.requestAnimationFrame(() => flushFrame(true));
  };

  useEffect(() => {
    if (draggingRef.current) return;
    pendingValueRef.current = null;
    window.cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
    renderValue(normalizedValue);
  }, [normalizedValue, renderValue]);

  useEffect(
    () => (): void => {
      window.cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  const updateFromPointer = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const bounds = event.currentTarget.getBoundingClientRect();
    scheduleValue(getSliderValueAtPosition(event.clientX, bounds.left, bounds.width, min, max, step));
  };

  const startDragging = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (disabled) return;
    draggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(event);
  };

  const continueDragging = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) updateFromPointer(event);
  };

  const commitDrag = (): void => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    flushFrame(false);
    if (!Object.is(valueRef.current, normalizedValue)) onChange(valueRef.current);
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
    const nextValue = normalizeSliderValue(valueRef.current + step * direction, min, max, step);
    renderValue(nextValue);
    if (!Object.is(nextValue, normalizedValue)) onChange(nextValue);
  };

  const sliderStyle: SliderStyle = {
    '--zenx-slider-progress': `${getSliderProgress(normalizedValue, min, max) * 100}%`,
  };

  return (
    <div className="zenx-slider">
      <button
        ref={sliderRef}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={normalizedValue}
        disabled={disabled}
        style={sliderStyle}
        onKeyDown={handleKeyDown}
        onPointerDown={startDragging}
        onPointerMove={continueDragging}
        onPointerUp={commitDrag}
        onPointerCancel={commitDrag}
        onLostPointerCapture={commitDrag}
      >
        <span className="zenx-slider-progress" />
        <span className="zenx-slider-thumb" />
      </button>
      <output ref={outputRef}>{formatValue?.(normalizedValue) ?? normalizedValue}</output>
    </div>
  );
}
