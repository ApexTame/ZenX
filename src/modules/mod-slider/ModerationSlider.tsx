import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { getModerationSliderAction, moderationSliderMaximum, type ModerationSliderAction } from '~/common/moderation';

interface ModerationSliderProps {
  children: ReactNode;
  busy: boolean;
  onBan: () => void;
  onDelete: () => void;
  onTimeout: (minutes: number) => void;
}

export function ModerationSlider({
  children,
  busy,
  onBan,
  onDelete,
  onTimeout,
}: ModerationSliderProps): React.JSX.Element {
  const [position, setPosition] = useState(0);
  const startX = useRef(0);
  const dragging = useRef(false);
  const currentAction = useRef<ModerationSliderAction>(getModerationSliderAction(0));

  const updatePosition = (value: number): void => {
    const nextPosition = Math.min(moderationSliderMaximum, Math.max(0, value));
    currentAction.current = getModerationSliderAction(nextPosition);
    setPosition(nextPosition);
  };

  const executeAction = (): void => {
    const action = currentAction.current;
    if (action.kind === 'delete') onDelete();
    if (action.kind === 'timeout') onTimeout(action.minutes);
    if (action.kind === 'ban') onBan();
    updatePosition(0);
  };

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>): void => {
    if (busy || event.button !== 0) return;
    event.stopPropagation();
    startX.current = event.clientX - position;
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>): void => {
    if (!dragging.current) return;
    event.preventDefault();
    updatePosition(event.clientX - startX.current);
  };

  const handlePointerEnd = (event: PointerEvent<HTMLButtonElement>, execute: boolean): void => {
    if (!dragging.current) return;
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (execute) executeAction();
    else updatePosition(0);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (busy) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      updatePosition(position + 20);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      updatePosition(position - 20);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      executeAction();
    } else if (event.key === 'Escape') {
      updatePosition(0);
    }
  };

  const action = getModerationSliderAction(position);

  return (
    <div className={`zenx-mod-slider ${action.kind}`} style={{ transform: `translateX(${position}px)` }}>
      <div className="zenx-mod-slider-background" style={{ width: position }}>
        <span>{action.label}</span>
      </div>
      <button
        className="zenx-mod-slider-handle"
        aria-label="Drag to moderate this message"
        aria-valuemax={moderationSliderMaximum}
        aria-valuemin={0}
        aria-valuenow={position}
        aria-valuetext={action.label || 'No moderation action selected'}
        disabled={busy}
        onKeyDown={handleKeyDown}
        onPointerCancel={(event) => handlePointerEnd(event, false)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => handlePointerEnd(event, true)}
      >
        <span />
      </button>
      {children}
    </div>
  );
}
