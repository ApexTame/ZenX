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
  const { sliderRef, outputRef, normalizedValue, startDragging, continueDragging, commitDrag, handleKeyDown } =
    useSlider({ value, min, max, step, disabled, formatValue, onPreview, onChange });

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
