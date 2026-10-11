export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

export type TooltipVariant = 'chat' | 'kick' | 'player' | 'settings';

export type TooltipAlignment = 'center' | 'start';

interface TooltipBounds {
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

export interface TooltipPosition {
  top: number;
  left: number;
  arrowOffset: number;
  placement: TooltipPlacement;
}

const viewportPadding = 8;
const oppositePlacements: Record<TooltipPlacement, TooltipPlacement> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

export function getTooltipPosition(
  anchor: TooltipBounds,
  tooltip: TooltipBounds,
  placement: TooltipPlacement,
  viewportWidth: number,
  viewportHeight: number,
  alignment: TooltipAlignment = 'center',
  offset = 8,
): TooltipPosition {
  const horizontal = placement === 'top' || placement === 'bottom';
  const availableSpace = {
    top: anchor.top - viewportPadding,
    bottom: viewportHeight - anchor.bottom - viewportPadding,
    left: anchor.left - viewportPadding,
    right: viewportWidth - anchor.right - viewportPadding,
  };
  const opposite = oppositePlacements[placement];
  const requiredSpace = (horizontal ? tooltip.height : tooltip.width) + offset;
  const resolvedPlacement =
    availableSpace[placement] < requiredSpace && availableSpace[opposite] > availableSpace[placement]
      ? opposite
      : placement;
  const requestedLeft = horizontal
    ? anchor.left + (anchor.width - tooltip.width) / 2
    : resolvedPlacement === 'left'
      ? anchor.left - tooltip.width - offset
      : anchor.right + offset;
  const requestedTop = horizontal
    ? resolvedPlacement === 'top'
      ? anchor.top - tooltip.height - offset
      : anchor.bottom + offset
    : alignment === 'start'
      ? anchor.top
      : anchor.top + (anchor.height - tooltip.height) / 2;
  const left = Math.min(Math.max(viewportPadding, requestedLeft), viewportWidth - tooltip.width - viewportPadding);
  const top = Math.min(Math.max(viewportPadding, requestedTop), viewportHeight - tooltip.height - viewportPadding);
  const center = horizontal ? anchor.left + anchor.width / 2 - left : anchor.top + anchor.height / 2 - top;
  const size = horizontal ? tooltip.width : tooltip.height;

  return {
    left,
    top,
    arrowOffset: Math.min(Math.max(viewportPadding, center), Math.max(viewportPadding, size - viewportPadding)),
    placement: resolvedPlacement,
  };
}
