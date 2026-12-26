import { useColorDrag } from '~/app/settings/components/inputs/color-picker/useColorDrag';
import { getSliderDirection } from '~/app/settings/components/inputs/sliderValue';
import type { KeyboardEvent, PointerEvent } from 'react';

interface ColorHueProps {
  hue: number;
  onChange: (hue: number) => void;
  onCommit: () => void;
  onCancel: () => void;
}

export function ColorHue({ hue, onChange, onCommit, onCancel }: ColorHueProps): React.JSX.Element {
  const updateFromPointer = (event: PointerEvent<HTMLButtonElement>, bounds: DOMRect): void => {
    if (bounds.width <= 0) return;
    const progress = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    onChange(progress * 359);
  };

  const dragHandlers = useColorDrag(updateFromPointer, onCommit, onCancel);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    const direction = getSliderDirection(event.key);
    if (!direction) return;

    event.preventDefault();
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
      {...dragHandlers}
      onKeyDown={handleKeyDown}
    >
      <span style={{ left: `${(hue / 359) * 100}%` }} />
    </button>
  );
}
