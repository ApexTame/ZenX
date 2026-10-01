import type { CSSProperties, FocusEventHandler, PointerEventHandler, ReactElement, ReactNode } from 'react';
import { cloneElement, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getTooltipPosition } from '~/app/settings/components/tooltipPosition';
import type {
  TooltipAlignment,
  TooltipPlacement,
  TooltipPosition,
  TooltipVariant,
} from '~/app/settings/components/tooltipPosition';

interface TooltipTriggerProps {
  onPointerEnter?: PointerEventHandler<HTMLElement>;
  onPointerLeave?: PointerEventHandler<HTMLElement>;
  onFocus?: FocusEventHandler<HTMLElement>;
  onBlur?: FocusEventHandler<HTMLElement>;
}

interface TooltipProps {
  children: ReactElement<TooltipTriggerProps>;
  content: ReactNode;
  variant?: TooltipVariant;
  placement?: TooltipPlacement;
  alignment?: TooltipAlignment;
}

type TooltipStyle = CSSProperties & { '--zenx-tooltip-arrow': string };

export function Tooltip({
  children,
  content,
  variant = 'kick',
  placement = 'top',
  alignment = 'center',
}: TooltipProps): React.JSX.Element {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [position, setPosition] = useState<TooltipPosition>({ top: 0, left: 0, arrowOffset: 0 });
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(
    (tooltip: HTMLDivElement): void => {
      if (!anchor?.isConnected) return;
      setPosition(
        getTooltipPosition(
          anchor.getBoundingClientRect(),
          tooltip.getBoundingClientRect(),
          placement,
          window.innerWidth,
          window.innerHeight,
          alignment,
        ),
      );
    },
    [alignment, anchor, placement],
  );

  const setTooltip = useCallback(
    (tooltip: HTMLDivElement | null): void => {
      tooltipRef.current = tooltip;
      if (tooltip) updatePosition(tooltip);
    },
    [updatePosition],
  );

  useEffect(() => {
    if (!anchor) return;

    const update = (): void => {
      if (tooltipRef.current) updatePosition(tooltipRef.current);
    };
    const hide = (): void => setAnchor(null);
    const hideOnClick = (event: MouseEvent): void => {
      if (event.target instanceof Node && anchor.contains(event.target)) return;
      hide();
    };
    const frame = requestAnimationFrame(update);
    window.addEventListener('resize', update);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('click', hideOnClick, true);
    return (): void => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', update);
      document.removeEventListener('scroll', hide, true);
      document.removeEventListener('click', hideOnClick, true);
    };
  }, [anchor, updatePosition]);

  const trigger = cloneElement(children, {
    onPointerEnter: (event) => {
      children.props.onPointerEnter?.(event);
      setAnchor(event.currentTarget);
    },
    onPointerLeave: (event) => {
      children.props.onPointerLeave?.(event);
      setAnchor(null);
    },
    onFocus: (event) => {
      children.props.onFocus?.(event);
      setAnchor(event.currentTarget);
    },
    onBlur: (event) => {
      children.props.onBlur?.(event);
      setAnchor(null);
    },
  });

  const style: TooltipStyle = {
    top: position.top,
    left: position.left,
    '--zenx-tooltip-arrow': `${position.arrowOffset}px`,
  };

  return (
    <>
      {trigger}
      {anchor &&
        createPortal(
          <div ref={setTooltip} className={`zenx-tooltip ${variant} ${placement}`} style={style}>
            <div className="zenx-tooltip-content">{content}</div>
          </div>,
          document.body,
        )}
    </>
  );
}
