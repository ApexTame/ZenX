import { useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import TrashIcon from '~/assets/Icons/global/TrashIcon';
import {
  dragToModerateMaximum,
  getDragToModerateAction,
  getDragToModerateOptions,
  type DragToModerateAction,
} from '~/common/moderation';

interface DragToModerateProps {
  children: ReactNode;
  busy: boolean;
  banned: boolean;
  onBan: () => void;
  onDelete: () => void;
  onTimeout: (minutes: number) => void;
  onUnban: () => void;
}

function isSelectedOption(option: DragToModerateAction, selected: DragToModerateAction): boolean {
  if (option.kind !== selected.kind) return false;
  if (option.kind === 'timeout' && selected.kind === 'timeout') return option.minutes === selected.minutes;
  return option.kind !== 'none';
}

export function DragToModerate({
  children,
  busy,
  banned,
  onBan,
  onDelete,
  onTimeout,
  onUnban,
}: DragToModerateProps): React.JSX.Element {
  const [position, setPosition] = useState(0);
  const startX = useRef(0);
  const dragging = useRef(false);
  const currentAction = useRef<DragToModerateAction>(getDragToModerateAction(0, banned));

  const updatePosition = (value: number): void => {
    const nextPosition = Math.min(dragToModerateMaximum, Math.max(0, value));
    currentAction.current = getDragToModerateAction(nextPosition, banned);
    setPosition(nextPosition);
  };

  const executeAction = (): void => {
    const action = currentAction.current;
    if (action.kind === 'delete') onDelete();
    if (action.kind === 'timeout') onTimeout(action.minutes);
    if (action.kind === 'ban') onBan();
    if (action.kind === 'unban') onUnban();
    updatePosition(0);
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    const mouseGesture = event.button === 1;
    const trackpadGesture = event.button === 0 && event.shiftKey;
    if (busy || (!mouseGesture && !trackpadGesture)) return;
    event.preventDefault();
    event.stopPropagation();
    startX.current = event.clientX - position;
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (!dragging.current) return;
    event.preventDefault();
    updatePosition(event.clientX - startX.current);
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>, execute: boolean): void => {
    if (!dragging.current) return;
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (execute) executeAction();
    else updatePosition(0);
  };

  const action = getDragToModerateAction(position, banned);
  const options = getDragToModerateOptions(banned);

  return (
    <div
      className="zenx-drag-to-moderate"
      style={{ transform: `translateX(${position}px)` }}
      onAuxClick={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onPointerCancel={(event) => handlePointerEnd(event, false)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => handlePointerEnd(event, true)}
    >
      <div className="zenx-drag-to-moderate-background" style={{ width: position }} aria-hidden="true">
        <div className="zenx-drag-to-moderate-options">
          {options.map((option) => (
            <span className={`${option.kind}${isSelectedOption(option, action) ? ' selected' : ''}`} key={option.label}>
              {option.kind === 'delete' ? <TrashIcon aria-hidden="true" /> : option.label}
            </span>
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}
