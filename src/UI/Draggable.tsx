import type { PointerEventHandler, ReactNode } from 'react';
import { useDraggable, type DraggablePosition } from '~/composables/useDraggable';

interface DraggableProps {
  className: string;
  initialPosition?: DraggablePosition;
  keepInViewport?: boolean;
  onClose: () => void;
  outsideSelector?: string;
  children: (startDragging: PointerEventHandler<HTMLElement>) => ReactNode;
}

export function Draggable({
  className,
  initialPosition,
  keepInViewport,
  onClose,
  outsideSelector,
  children,
}: DraggableProps): React.JSX.Element {
  const { element, style, startDragging } = useDraggable({
    initialPosition,
    keepInViewport,
    viewportPadding: keepInViewport ? 10 : 0,
    closeOnOutside: true,
    onClose,
    outsideSelector,
  });

  return (
    <div ref={element} className={className} style={style}>
      {children(startDragging)}
    </div>
  );
}
