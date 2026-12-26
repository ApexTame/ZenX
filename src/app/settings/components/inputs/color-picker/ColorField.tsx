import { useColorDrag } from '~/app/settings/components/inputs/color-picker/useColorDrag';
import type { HsvColor } from '~/common/color';
import type { KeyboardEvent, PointerEvent } from 'react';

interface ColorFieldProps {
  color: HsvColor;
  hueColor: string;
  onChange: (color: HsvColor) => void;
  onCommit: () => void;
  onCancel: () => void;
}

export function ColorField({ color, hueColor, onChange, onCommit, onCancel }: ColorFieldProps): React.JSX.Element {
  const updateFromPointer = (event: PointerEvent<HTMLDivElement>, bounds: DOMRect): void => {
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const saturation = ((event.clientX - bounds.left) / bounds.width) * 100;
    const value = (1 - (event.clientY - bounds.top) / bounds.height) * 100;
    onChange({ ...color, saturation, value });
  };

  const dragHandlers = useColorDrag(updateFromPointer, onCommit, onCancel);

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
      tabIndex={0}
      role="slider"
      aria-label="Color saturation and brightness"
      aria-description="Use Left and Right for saturation, Up and Down for brightness."
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(color.saturation)}
      aria-valuetext={`${Math.round(color.saturation)}% saturation, ${Math.round(color.value)}% brightness`}
      style={{ backgroundColor: hueColor }}
      {...dragHandlers}
      onKeyDown={handleKeyDown}
    >
      <span style={{ left: `${color.saturation}%`, top: `${100 - color.value}%` }} />
    </div>
  );
}
