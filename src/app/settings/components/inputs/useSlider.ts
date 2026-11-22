import {
  getSliderProgress,
  getSliderValueAtPosition,
  normalizeSliderValue,
} from '~/app/settings/components/inputs/sliderValue';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useCallback, useEffect, useRef } from 'react';

export interface SliderProps {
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

export function useSlider({
  value,
  min,
  max,
  step,
  disabled,
  formatValue,
  onPreview,
  onChange,
}: Omit<SliderProps, 'label'>) {
  const sliderRef = useRef<HTMLButtonElement>(null);
  const outputRef = useRef<HTMLOutputElement>(null);
  const valueRef = useRef(normalizeSliderValue(value, min, max, step));
  const pendingValueRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const boundsRef = useRef<DOMRect | null>(null);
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
    if (!Object.is(valueRef.current, normalizedValue)) renderValue(normalizedValue);
  }, [normalizedValue, renderValue]);

  useEffect(
    () => (): void => {
      window.cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  const updateFromPointer = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const bounds = boundsRef.current ?? event.currentTarget.getBoundingClientRect();
    scheduleValue(getSliderValueAtPosition(event.clientX, bounds.left, bounds.width, min, max, step));
  };

  const startDragging = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (disabled) return;
    draggingRef.current = true;
    boundsRef.current = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(event);
  };

  const continueDragging = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) updateFromPointer(event);
  };

  const commitDrag = (): void => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    boundsRef.current = null;
    flushFrame(false);
    if (!Object.is(valueRef.current, normalizedValue)) onChange(valueRef.current);
    else onPreview?.(valueRef.current);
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

  return { sliderRef, outputRef, normalizedValue, startDragging, continueDragging, commitDrag, handleKeyDown };
}
