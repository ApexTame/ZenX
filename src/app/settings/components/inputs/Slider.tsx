import { getSliderProgress } from '~/app/settings/components/inputs/sliderValue';
import type { CSSProperties } from 'react';
import { useSlider } from '~/app/settings/components/inputs/useSlider';
import type { SliderProps } from '~/app/settings/components/inputs/useSlider';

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
  const {
    sliderRef,
    outputRef,
    normalizedValue,
    startDragging,
    continueDragging,
    commitDrag,
    cancelDrag,
    handleKeyDown,
  } = useSlider({ value, min, max, step, disabled, formatValue, onPreview, onChange });

  const formattedValue = formatValue?.(normalizedValue);
  const sliderStyle: SliderStyle = {
    '--zenx-slider-progress': `${getSliderProgress(normalizedValue, min, max) * 100}%`,
  };

  return (
    <div className="zenx-slider">
      <button
        ref={sliderRef}
        type="button"
        role="slider"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={normalizedValue}
        aria-valuetext={formattedValue}
        disabled={disabled}
        style={sliderStyle}
        onKeyDown={handleKeyDown}
        onPointerDown={startDragging}
        onPointerMove={continueDragging}
        onPointerUp={commitDrag}
        onPointerCancel={cancelDrag}
        onLostPointerCapture={commitDrag}
      >
        <span />
        <span />
      </button>
      <output ref={outputRef}>{formattedValue ?? normalizedValue}</output>
    </div>
  );
}
