import type { CSSProperties, FocusEventHandler, PointerEventHandler, ReactElement, ReactNode } from 'react';
import { cloneElement, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getTooltipPosition } from '~/UI/tooltipPosition';
import type { TooltipAlignment, TooltipPlacement, TooltipPosition, TooltipVariant } from '~/UI/tooltipPosition';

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
  offset?: number;
}

type TooltipStyle = CSSProperties & { '--zenx-tooltip-arrow': string };

interface TooltipPortalProps {
  variant: TooltipVariant;
  position: TooltipPosition;
  setTooltip: (node: HTMLDivElement | null) => void;
  children: ReactNode;
}

export function TooltipPortal({ variant, position, setTooltip, children }: TooltipPortalProps): React.JSX.Element {
  const style: TooltipStyle = {
    top: position.top,
    left: position.left,
    '--zenx-tooltip-arrow': `${position.arrowOffset}px`,
  };

  return createPortal(
    <div
      ref={setTooltip}
      role="tooltip"
      className="zenx-tooltip"
      data-variant={variant}
      data-placement={position.placement}
      style={style}
    >
      <div className="zenx-tooltip-content">{children}</div>
    </div>,
    document.fullscreenElement ?? document.body,
  );
}

export function Tooltip({
  children,
  content,
  variant = 'kick',
  placement = 'top',
  alignment = 'center',
  offset = variant === 'player' ? 2 : 8,
}: TooltipProps): React.JSX.Element {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const visible = Boolean(anchor) && content !== null && content !== undefined;
  const [position, setPosition] = useState<TooltipPosition>({ top: 0, left: 0, arrowOffset: 0, placement });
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
          offset,
        ),
      );
    },
    [alignment, anchor, offset, placement],
  );

  const setTooltip = useCallback(
    (tooltip: HTMLDivElement | null): void => {
      tooltipRef.current = tooltip;
      if (tooltip) updatePosition(tooltip);
    },
    [updatePosition],
  );

  useEffect(() => {
    if (!anchor || !visible) return;

    const update = (): void => {
      if (tooltipRef.current) updatePosition(tooltipRef.current);
    };
    const hide = (): void => setAnchor(null);
    const hideOnScroll = (event: Event): void => {
      const target = event.target;
      if (target instanceof Node && target !== document && !target.contains(anchor)) return;
      hide();
    };
    const hideOnPointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && anchor.contains(event.target)) return;
      hide();
    };
    const resizeObserver = new ResizeObserver(update);
    if (tooltipRef.current) resizeObserver.observe(tooltipRef.current);
    window.addEventListener('resize', update);
    document.addEventListener('scroll', hideOnScroll, { capture: true, passive: true });
    document.addEventListener('pointerdown', hideOnPointerDown, true);
    return (): void => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', update);
      document.removeEventListener('scroll', hideOnScroll, true);
      document.removeEventListener('pointerdown', hideOnPointerDown, true);
    };
  }, [anchor, updatePosition, visible]);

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

  return (
    <>
      {trigger}
      {visible && (
        <TooltipPortal variant={variant} position={position} setTooltip={setTooltip}>
          {content}
        </TooltipPortal>
      )}
    </>
  );
}
