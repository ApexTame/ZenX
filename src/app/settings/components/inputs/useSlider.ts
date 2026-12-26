import {
  getSliderProgress,
  getSliderValueAtPosition,
  normalizeSliderValue,
} from '~/app/settings/components/inputs/sliderValue';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useCallback, useEffectEvent, useLayoutEffect, useRef } from 'react';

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
  const normalizedValue = normalizeSliderValue(value, min, max, step);
  const valueRef = useRef(normalizedValue);
  const pendingValueRef = useRef<number | null>(null);
  const pointerRef = useRef<number | null>(null);
  const previewedRef = useRef(false);
  const boundsRef = useRef<DOMRect | null>(null);
  const frameRef = useRef(0);

  const renderValue = useCallback(
    (nextValue: number): void => {
      valueRef.current = nextValue;
      const slider = sliderRef.current;
      const formatted = formatValue?.(nextValue);
      if (slider) {
        const progress = getSliderProgress(nextValue, min, max) * 100;
        slider.style.setProperty('--zenx-slider-progress', `${progress}%`);
        slider.setAttribute('aria-valuenow', String(nextValue));
        if (formatted !== undefined) slider.setAttribute('aria-valuetext', formatted);
      }
      if (outputRef.current) outputRef.current.value = formatted ?? String(nextValue);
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
    if (shouldPreview && onPreview) {
      previewedRef.current = true;
      onPreview(nextValue);
    }
  };

  const scheduleValue = (nextValue: number): void => {
    pendingValueRef.current = nextValue;
    if (frameRef.current) return;
    frameRef.current = window.requestAnimationFrame(() => flushFrame(true));
  };

  const resetDrag = (): void => {
    const pointerId = pointerRef.current;
    pointerRef.current = null;
    const slider = sliderRef.current;
    if (pointerId !== null && slider?.hasPointerCapture(pointerId)) slider.releasePointerCapture(pointerId);
    boundsRef.current = null;
    pendingValueRef.current = null;
    window.cancelAnimationFrame(frameRef.current);
    frameRef.current = 0;
    if (previewedRef.current) onPreview?.(normalizedValue);
    previewedRef.current = false;
  };

  const disposeDrag = useEffectEvent(resetDrag);
  useLayoutEffect(() => () => disposeDrag(), [disabled]);

  useLayoutEffect(() => {
    if (pointerRef.current !== null) return;
    if (!Object.is(valueRef.current, normalizedValue)) renderValue(normalizedValue);
  }, [disabled, normalizedValue, renderValue]);

  const updateFromPointer = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const bounds = boundsRef.current ?? event.currentTarget.getBoundingClientRect();
    scheduleValue(getSliderValueAtPosition(event.clientX, bounds.left, bounds.width, min, max, step));
  };

  const startDragging = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (disabled || event.button !== 0 || !event.isPrimary || pointerRef.current !== null) return;
    pointerRef.current = event.pointerId;
    boundsRef.current = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(event);
  };

  const continueDragging = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (event.pointerId === pointerRef.current && event.currentTarget.hasPointerCapture(event.pointerId)) {
      updateFromPointer(event);
    }
  };

  const cancelDrag = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (event.pointerId !== pointerRef.current) return;
    resetDrag();
    renderValue(normalizedValue);
  };

  const commitDrag = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (event.pointerId !== pointerRef.current) return;
    pointerRef.current = null;
    boundsRef.current = null;
    flushFrame(false);
    if (!Object.is(valueRef.current, value)) onChange(valueRef.current);
    else if (previewedRef.current) onPreview?.(normalizedValue);
    previewedRef.current = false;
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
    if (!Object.is(nextValue, value)) onChange(nextValue);
  };

  return {
    sliderRef,
    outputRef,
    normalizedValue,
    startDragging,
    continueDragging,
    commitDrag,
    cancelDrag,
    handleKeyDown,
  };
}
