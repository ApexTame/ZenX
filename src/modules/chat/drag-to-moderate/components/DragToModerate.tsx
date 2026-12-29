import type { ReactNode } from 'react';
import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import { dragToModerateMaximum } from '~/modules/chat/drag-to-moderate/dragModeration';
import { useDragToModerate } from '~/modules/chat/drag-to-moderate/useDragToModerate';
import type { DragModerationOptions } from '~/modules/chat/drag-to-moderate/useDragToModerate';

interface DragToModerateProps extends DragModerationOptions {
  children: ReactNode;
}

export function DragToModerate({ children, ...actions }: DragToModerateProps): React.JSX.Element {
  const { containerRef, cellRef, position, action, options, handlePointerDown, handlePointerMove, handlePointerEnd } =
    useDragToModerate(actions);
  const optionWidth = dragToModerateMaximum / options.length;
  // Reveal at least one full cell and keep the selection clear of the chat scrollbar on narrow rows.
  const reveal = action ? Math.max(position, optionWidth) : position;
  const rowStyle = position > 0 ? { transform: `translateX(min(${position}px, 100% - 8px))` } : undefined;

  return (
    <div
      ref={containerRef}
      className="zenx-drag-mod"
      style={rowStyle}
      onAuxClick={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onPointerCancel={(event) => handlePointerEnd(event, false)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => handlePointerEnd(event, true)}
    >
      {position > 0 && (
        <div className="zenx-drag-mod-backdrop" style={{ left: -position, width: reveal }} aria-hidden="true">
          <div className="zenx-drag-mod-options" style={{ width: dragToModerateMaximum }}>
            {options.map((option, index) => {
              const selected = option === action;
              return (
                <span
                  ref={selected ? cellRef : undefined}
                  data-action={option.kind}
                  data-selected={selected || undefined}
                  key={option.label}
                  style={selected ? { translate: `${reveal - (index + 1) * optionWidth}px` } : undefined}
                >
                  {option.kind === 'delete' ? <DeleteIcon /> : option.label}
                </span>
              );
            })}
          </div>
        </div>
      )}
      {children}
    </div>
  );
}
