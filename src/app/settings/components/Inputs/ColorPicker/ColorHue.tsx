import type { KeyboardEvent, PointerEvent } from 'react';

interface ColorHueProps {
  hue: number;
  onChange: (hue: number) => void;
  onCommit: () => void;
}

export function ColorHue({ hue, onChange, onCommit }: ColorHueProps): React.JSX.Element {
  const updateFromPointer = (event: PointerEvent<HTMLButtonElement>): void => {
    const bounds = event.currentTarget.getBoundingClientRect();
    onChange(((event.clientX - bounds.left) / bounds.width) * 359);
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(event);
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>): void => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) updateFromPointer(event);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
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
    onChange(hue + direction);
    onCommit();
  };

  return (
    <button
      className="zenx-color-picker-hue"
      aria-label="Hue"
      aria-valuemin={0}
      aria-valuemax={359}
      aria-valuenow={Math.round(hue)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={onCommit}
      onPointerCancel={onCommit}
      onKeyDown={handleKeyDown}
    >
      <span className="zenx-color-picker-hue-thumb" style={{ left: `${(hue / 359) * 100}%` }} />
    </button>
  );
}
