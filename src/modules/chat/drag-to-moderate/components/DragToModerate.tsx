import type { ReactNode } from 'react';
import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import type { DragToModerateAction } from '~/modules/chat/drag-to-moderate/dragModeration';
import { useDragToModerate } from '~/modules/chat/drag-to-moderate/useDragToModerate';
interface DragToModerateProps {
  children: ReactNode;
  busy: boolean;
  banned: boolean;
  onBan: () => void;
  onDelete?: () => void;
  onTimeout: (minutes: number) => void;
  onUnban: () => void;
}

function isSelectedOption(option: DragToModerateAction, selected: DragToModerateAction): boolean {
  if (option.kind !== selected.kind) return false;
  if (option.kind === 'timeout' && selected.kind === 'timeout') return option.minutes === selected.minutes;
  return option.kind !== 'none';
}

export function DragToModerate({ children, ...actions }: DragToModerateProps): React.JSX.Element {
  const { containerRef, position, action, options, handlePointerDown, handlePointerMove, handlePointerEnd } =
    useDragToModerate(actions);
  return (
    <div
      ref={containerRef}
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
            <span
              data-action={option.kind}
              data-selected={isSelectedOption(option, action) || undefined}
              key={option.label}
            >
              {option.kind === 'delete' ? <DeleteIcon /> : option.label}
            </span>
          ))}
        </div>
      </div>
      {children}
    </div>
  );
}
