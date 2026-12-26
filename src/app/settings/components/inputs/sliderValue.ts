function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function getStepPrecision(step: number): number {
  return String(step).split('.')[1]?.length ?? 0;
}

export function getSliderDirection(key: string): -1 | 0 | 1 {
  if (key === 'ArrowLeft' || key === 'ArrowDown') return -1;
  if (key === 'ArrowRight' || key === 'ArrowUp') return 1;
  return 0;
}

export function normalizeSliderValue(value: number, minimum: number, maximum: number, step: number): number {
  const clamped = clamp(value, minimum, maximum);
  const stepped = minimum + Math.round((clamped - minimum) / step) * step;
  return Number(clamp(stepped, minimum, maximum).toFixed(getStepPrecision(step)));
}

export function getSliderProgress(value: number, minimum: number, maximum: number): number {
  if (maximum === minimum) return 0;
  return clamp((value - minimum) / (maximum - minimum), 0, 1);
}

export function getSliderValueAtPosition(
  pointerX: number,
  trackLeft: number,
  trackWidth: number,
  minimum: number,
  maximum: number,
  step: number,
): number {
  if (trackWidth <= 0) return minimum;
  const progress = clamp((pointerX - trackLeft) / trackWidth, 0, 1);
  return normalizeSliderValue(minimum + (maximum - minimum) * progress, minimum, maximum, step);
}
