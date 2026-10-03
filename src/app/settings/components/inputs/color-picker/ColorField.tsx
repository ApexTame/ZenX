import type { HsvColor } from '~/common/color';
import type { KeyboardEvent, PointerEvent } from 'react';

interface ColorFieldProps {
  color: HsvColor;
  hueColor: string;
  onChange: (color: HsvColor) => void;
  onCommit: () => void;
}

export function ColorField({ color, hueColor, onChange, onCommit }: ColorFieldProps): React.JSX.Element {
  const updateFromPointer = (event: PointerEvent<HTMLDivElement>): void => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const saturation = ((event.clientX - bounds.left) / bounds.width) * 100;
    const value = (1 - (event.clientY - bounds.top) / bounds.height) * 100;
    onChange({ ...color, saturation, value });
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(event);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) updateFromPointer(event);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const nextColor = { ...color };
    if (event.key === 'ArrowLeft') nextColor.saturation -= 1;
    else if (event.key === 'ArrowRight') nextColor.saturation += 1;
    else if (event.key === 'ArrowUp') nextColor.value += 1;
    else if (event.key === 'ArrowDown') nextColor.value -= 1;
    else return;

    event.preventDefault();
    onChange(nextColor);
    onCommit();
  };

  return (
    <div
      className="zenx-color-picker-field"
      tabIndex={0}
      aria-label="Color saturation and brightness"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(color.value)}
      aria-valuetext={`${Math.round(color.saturation)}% saturation, ${Math.round(color.value)}% brightness`}
      style={{ backgroundColor: hueColor }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={onCommit}
      onPointerCancel={onCommit}
      onKeyDown={handleKeyDown}
    >
      <span
        className="zenx-color-picker-field-cursor"
        style={{ left: `${color.saturation}%`, top: `${100 - color.value}%` }}
      />
    </div>
  );
}
