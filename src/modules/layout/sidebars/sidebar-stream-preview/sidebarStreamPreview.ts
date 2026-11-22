import { createElement } from 'react';
import { findReactComponent, getReactHost, patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { createObjectId } from '~/composables/usePlayerHost';
import { readSidebarChannel } from '~/modules/layout/sidebars/nativeSidebar';
import { SidebarStreamPreviewCard } from '~/modules/layout/sidebars/sidebar-stream-preview/components/SidebarStreamPreviewCard';
import { mountComponent } from '~/modules/mountComponent';
import type { FollowedChannel } from '~/types/channel';

export const DefaultPreviewSize = { width: 304, height: 214 } as const;
export const MinPreviewSize = { width: 180, height: 120 } as const;
export const MaxPreviewSize = { width: 800, height: 600 } as const;

const DefaultDelaySeconds = 0.25;
const MaxDelaySeconds = 5;
const GapPx = 8;
const PaddingPx = 8;
const CloseGraceMs = 140;

export interface SidebarPreviewSize {
  width: number;
  height: number;
}

export interface SidebarPreviewPosition {
  left: number;
  top: number;
}

interface SidebarPreviewConfiguration {
  audioEnabled: boolean;
  delaySeconds: number;
  size: SidebarPreviewSize;
}

let configuration: SidebarPreviewConfiguration = {
  audioEnabled: false,
  delaySeconds: DefaultDelaySeconds,
  size: { ...DefaultPreviewSize },
};
let refreshActivePreview: (() => void) | null = null;

export function clampPreviewDimension(axis: keyof SidebarPreviewSize, value: number): number {
  return Number.isFinite(value)
    ? Math.min(MaxPreviewSize[axis], Math.max(MinPreviewSize[axis], Math.round(value)))
    : DefaultPreviewSize[axis];
}

export function parseSidebarPreviewSize(value: unknown): SidebarPreviewSize {
  const match = typeof value === 'string' ? /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/iu.exec(value) : null;
  if (!match) return { ...DefaultPreviewSize };
  return {
    width: clampPreviewDimension('width', Number(match[1])),
    height: clampPreviewDimension('height', Number(match[2])),
  };
}

export function formatSidebarPreviewSize(size: SidebarPreviewSize): string {
  return `${clampPreviewDimension('width', size.width)}x${clampPreviewDimension('height', size.height)}`;
}

export function updateSidebarStreamPreview(update: { audioEnabled?: boolean; delay?: number; size?: string }): void {
  const next: SidebarPreviewConfiguration = {
    audioEnabled: update.audioEnabled ?? configuration.audioEnabled,
    delaySeconds:
      update.delay !== undefined
        ? Number.isFinite(update.delay)
          ? Math.min(MaxDelaySeconds, Math.max(0, update.delay))
          : DefaultDelaySeconds
        : configuration.delaySeconds,
    size: update.size !== undefined ? parseSidebarPreviewSize(update.size) : configuration.size,
  };
  const visualChanged =
    next.audioEnabled !== configuration.audioEnabled ||
    next.size.width !== configuration.size.width ||
    next.size.height !== configuration.size.height;
  configuration = next;
  if (visualChanged) refreshActivePreview?.();
}

function getSidebarPreviewPosition(
  anchor: Pick<DOMRect, 'top' | 'left' | 'right' | 'height'>,
  viewportWidth: number,
  viewportHeight: number,
  size: SidebarPreviewSize,
): SidebarPreviewPosition {
  const width = Math.min(size.width, Math.max(0, viewportWidth - PaddingPx * 2));
  const height = Math.min(size.height, Math.max(0, viewportHeight - PaddingPx * 2));
  const right = anchor.right + GapPx;
  const left = right + width <= viewportWidth - PaddingPx ? right : anchor.left - width - GapPx;
  const top = anchor.top + anchor.height / 2 - height / 2;

  return {
    left: Math.max(PaddingPx, Math.min(left, viewportWidth - width - PaddingPx)),
    top: Math.max(PaddingPx, Math.min(top, viewportHeight - height - PaddingPx)),
  };
}

interface SidebarTooltipProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function findSidebarTooltip(rowFiber: ReactFiber): ReactFiber<SidebarTooltipProps> | null {
  return findReactComponent<SidebarTooltipProps>(
    (candidate) =>
      typeof candidate.type === 'function' &&
      typeof candidate.memoizedProps?.open === 'boolean' &&
      typeof candidate.memoizedProps.onOpenChange === 'function',
    rowFiber,
  );
}

export function startSidebarStreamPreview(): () => void {
  const mount = mountComponent(null);
  const channels = new WeakMap<HTMLElement, FollowedChannel>();
  const tooltips = new Map<HTMLElement, ReactFiber<SidebarTooltipProps>>();
  const identifyRow = createObjectId();
  const windowListeners = new AbortController();
  const listenerOptions = { signal: windowListeners.signal };

  let openTimer = 0;
  let closeTimer = 0;
  let activeRow: HTMLElement | null = null;
  let isOpen = false;
  let cardNode: HTMLDivElement | null = null;

  const closeNativeTooltips = (): void => {
    for (const [row, tooltipFiber] of tooltips) {
      const props = tooltipFiber.memoizedProps;
      const alternateProps = tooltipFiber.alternate?.memoizedProps;
      if (row !== activeRow && !props?.open && !alternateProps?.open) continue;
      const onOpenChange = props?.onOpenChange ?? alternateProps?.onOpenChange;
      if (typeof onOpenChange === 'function') onOpenChange(false);
    }
  };

  const keepOpen = (): void => {
    window.clearTimeout(closeTimer);
    closeTimer = 0;
  };

  const hide = (): void => {
    window.clearTimeout(openTimer);
    openTimer = 0;
    keepOpen();
    activeRow = null;
    if (!isOpen) return;
    isOpen = false;
    mount.render(null);
  };

  const scheduleClose = (): void => {
    if (!isOpen) {
      hide();
      return;
    }
    keepOpen();
    closeTimer = window.setTimeout(hide, CloseGraceMs);
  };

  const setCardNode = (node: HTMLDivElement | null): void => {
    cardNode = node;
  };

  const leaveCard = (relatedTarget: EventTarget | null): void => {
    if (relatedTarget instanceof Node && activeRow?.contains(relatedTarget)) return;
    scheduleClose();
  };

  const render = (): void => {
    if (!isOpen || !activeRow) return;
    const channel = activeRow.isConnected ? channels.get(activeRow) : undefined;
    if (!channel?.isLive) {
      hide();
      return;
    }
    const { audioEnabled, size } = configuration;
    const position = getSidebarPreviewPosition(
      activeRow.getBoundingClientRect(),
      window.innerWidth,
      window.innerHeight,
      size,
    );
    mount.render(
      createElement(SidebarStreamPreviewCard, {
        channel,
        position,
        size,
        audioEnabled,
        cardRef: setCardNode,
        onPointerEnter: keepOpen,
        onPointerLeave: leaveCard,
      }),
    );
  };

  const activateRow = (row: HTMLElement): void => {
    if (activeRow === row) {
      keepOpen();
      return;
    }
    hide();
    activeRow = row;

    const show = (): void => {
      openTimer = 0;
      if (activeRow !== row) return;
      isOpen = true;
      closeNativeTooltips();
      render();
    };
    const delayMs = configuration.delaySeconds * 1_000;
    if (delayMs > 0) openTimer = window.setTimeout(show, delayMs);
    else show();
  };

  const leaveRow = (row: HTMLElement, relatedTarget: EventTarget | null): void => {
    if (activeRow !== row) return;
    if (relatedTarget instanceof Node && (row.contains(relatedTarget) || cardNode?.contains(relatedTarget))) return;
    scheduleClose();
  };

  const stopRows = watchReactComponents<Record<string, unknown>, HTMLElement>({
    identify: (fiber) => {
      if (typeof fiber.type !== 'function' || !fiber.memoizedProps) return null;
      const channel = readSidebarChannel(fiber.memoizedProps);
      if (!channel?.isLive) return null;
      const element = getReactHost(fiber);
      if (!element) return null;
      channels.set(element, channel);
      return { key: `${identifyRow(element)}:${channel.channelSlug}`, data: element };
    },
    hook: (fiber, row) => {
      const rowController = new AbortController();
      const options = { signal: rowController.signal };
      const onEnter = (): void => activateRow(row);
      const onLeave = (event: PointerEvent | FocusEvent): void => leaveRow(row, event.relatedTarget);

      // Keep Kick's native Radix tooltip closed while ZenX's preview card is open.
      const tooltipFiber = findSidebarTooltip(fiber);
      if (tooltipFiber) tooltips.set(row, tooltipFiber);
      const restoreTooltip = tooltipFiber
        ? patchReactRenderer<SidebarTooltipProps>(
            tooltipFiber,
            (original) =>
              function (props) {
                const { onOpenChange } = props;
                if (isOpen && props.open && onOpenChange) {
                  queueMicrotask(() => onOpenChange(false));
                }
                return original.call(this, {
                  ...props,
                  open: isOpen ? false : props.open,
                  onOpenChange: onOpenChange
                    ? (next: boolean): void => {
                        if (!next || !isOpen) onOpenChange(next);
                      }
                    : onOpenChange,
                });
              },
          )
        : null;

      row.addEventListener('pointerenter', onEnter, options);
      row.addEventListener('pointerleave', onLeave, options);
      row.addEventListener('focusin', onEnter, options);
      row.addEventListener('focusout', onLeave, options);

      return (): void => {
        rowController.abort();
        restoreTooltip?.();
        if (tooltips.get(row) === tooltipFiber) tooltips.delete(row);
        if (activeRow === row) hide();
      };
    },
  });

  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') hide();
    },
    listenerOptions,
  );
  window.addEventListener('resize', hide, listenerOptions);
  window.addEventListener(
    'scroll',
    (event) => {
      if (
        activeRow &&
        (event.target === document ||
          event.target === window ||
          (event.target instanceof Node && event.target.contains(activeRow)))
      ) {
        hide();
      }
    },
    { ...listenerOptions, capture: true, passive: true },
  );

  refreshActivePreview = render;

  return (): void => {
    if (refreshActivePreview === render) refreshActivePreview = null;
    hide();
    windowListeners.abort();
    stopRows();
    mount.unmount();
  };
}
