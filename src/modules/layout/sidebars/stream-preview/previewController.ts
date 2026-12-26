import { createElement } from 'react';
import { findReactComponent, patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { mountComponent } from '~/modules/mountComponent';
import {
  asNativeHoverCardApi,
  clearSidebarHoverCards,
  findNativeHoverCardApi,
  findSidebarHoverCardStore,
  registerSidebarHoverCardHook,
} from '~/modules/layout/sidebars/core/kickSidebar';
import type { NativeHoverCardApi, NativeSidebarHoverCardStore } from '~/modules/layout/sidebars/core/kickSidebar';
import { getSidebarRowsSnapshot, subscribeSidebarRows } from '~/modules/layout/sidebars/core/sidebarStore';
import type { SidebarRowHost } from '~/modules/layout/sidebars/core/sidebarTypes';
import { StreamPreviewCard } from '~/modules/layout/sidebars/stream-preview/components/StreamPreviewCard';
import {
  getSidebarPreviewConfig,
  subscribePreviewConfig,
} from '~/modules/layout/sidebars/stream-preview/previewConfig';
import type {
  SidebarPreviewPosition,
  SidebarPreviewSize,
} from '~/modules/layout/sidebars/stream-preview/previewConfig';
import type { FollowedChannel } from '~/types/channel';

const GapPx = 8;
const PaddingPx = 8;
const CloseGraceMs = 140;

interface NativeTooltipProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

interface RowBinding {
  channel: FollowedChannel;
  fiber: ReactFiber;
  tooltipFiber: ReactFiber<NativeTooltipProps> | null;
  dispose: () => void;
}

function findNativeTooltip(rowFiber: ReactFiber): ReactFiber<NativeTooltipProps> | null {
  return findReactComponent<NativeTooltipProps>(
    (candidate) =>
      typeof candidate.type === 'function' &&
      typeof candidate.memoizedProps?.open === 'boolean' &&
      typeof candidate.memoizedProps.onOpenChange === 'function',
    rowFiber,
  );
}

function computePreviewPosition(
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

export function startSidebarStreamPreview(): () => void {
  const mount = mountComponent(null);
  const bindings = new Map<HTMLElement, RowBinding>();
  const hoverCardProviders = new Set<ReactFiber<Record<string, unknown>>>();
  const suppressedHoverStores = new Map<NativeSidebarHoverCardStore, { count: number; restore: () => void }>();
  const windowListeners = new AbortController();
  const listenerOptions = { signal: windowListeners.signal };

  let openTimer = 0;
  let closeTimer = 0;
  let activeRow: HTMLElement | null = null;
  let isOpen = false;
  let cardNode: HTMLDivElement | null = null;

  const setOpenFlag = (open: boolean): void => {
    if (open) document.documentElement.setAttribute('data-zenx-stream-preview-open', '');
    else document.documentElement.removeAttribute('data-zenx-stream-preview-open');
  };

  const acquireHoverCardSuppression = (store: NativeSidebarHoverCardStore): (() => void) => {
    let entry = suppressedHoverStores.get(store);
    if (!entry) {
      entry = {
        count: 0,
        restore: registerSidebarHoverCardHook(store, { suppressOpen: () => isOpen || activeRow !== null }),
      };
      suppressedHoverStores.set(store, entry);
    }
    entry.count += 1;
    let released = false;
    return (): void => {
      if (released) return;
      released = true;
      entry.count -= 1;
      if (entry.count > 0) return;
      suppressedHoverStores.delete(store);
      entry.restore();
    };
  };

  const closeNativeTooltips = (): void => {
    const hoverApis = new Set<NativeHoverCardApi>();
    for (const provider of hoverCardProviders) {
      const current = asNativeHoverCardApi(provider.memoizedProps?.value);
      const alternate = asNativeHoverCardApi(provider.alternate?.memoizedProps?.value);
      if (current) hoverApis.add(current);
      if (alternate) hoverApis.add(alternate);
    }
    for (const [row, { fiber, tooltipFiber }] of bindings) {
      const live = findNativeHoverCardApi(fiber.alternate ?? fiber) ?? findNativeHoverCardApi(fiber);
      if (live) hoverApis.add(live);
      if (!tooltipFiber) continue;
      const props = tooltipFiber.memoizedProps;
      const alternateProps = tooltipFiber.alternate?.memoizedProps;
      if (row !== activeRow && !props?.open && !alternateProps?.open) continue;
      const onOpenChange = props?.onOpenChange ?? alternateProps?.onOpenChange;
      if (typeof onOpenChange === 'function') onOpenChange(false);
    }
    for (const api of hoverApis) {
      api.setOpen(false);
    }
    for (const store of suppressedHoverStores.keys()) {
      clearSidebarHoverCards(store);
    }
  };

  // Watch live sidebar HoverCard providers so delayed native open timers (320ms) are closed immediately.
  const stopHoverProviders = watchReactComponents<Record<string, unknown>, NativeHoverCardApi>({
    filter: 'provider',
    identify: (fiber) => {
      const api = asNativeHoverCardApi(fiber.memoizedProps?.value);
      if (!api || !findSidebarHoverCardStore(fiber)) return null;
      return { key: `hover-api:${api.open ? 'open' : 'closed'}`, data: api };
    },
    hook: (fiber, api) => {
      hoverCardProviders.add(fiber);
      if (api.open && (isOpen || activeRow !== null)) {
        queueMicrotask(() => api.setOpen(false));
      }
      return (): void => {
        hoverCardProviders.delete(fiber);
      };
    },
  });

  const keepOpen = (): void => {
    window.clearTimeout(closeTimer);
    closeTimer = 0;
  };

  const hide = (): void => {
    window.clearTimeout(openTimer);
    openTimer = 0;
    keepOpen();
    activeRow = null;
    setOpenFlag(false);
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

  const renderCard = (): void => {
    if (!isOpen || !activeRow) return;
    const channel = activeRow.isConnected ? bindings.get(activeRow)?.channel : undefined;
    if (!channel?.isLive) {
      hide();
      return;
    }

    const { audioEnabled, size } = getSidebarPreviewConfig();
    const position = computePreviewPosition(
      activeRow.getBoundingClientRect(),
      window.innerWidth,
      window.innerHeight,
      size,
    );
    mount.render(
      createElement(StreamPreviewCard, {
        channel,
        position,
        size,
        audioEnabled,
        cardRef: (node) => {
          cardNode = node;
        },
        onPointerEnter: keepOpen,
        onPointerLeave: (relatedTarget) => {
          if (relatedTarget instanceof Node && activeRow?.contains(relatedTarget)) return;
          scheduleClose();
        },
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
    setOpenFlag(true);
    closeNativeTooltips();

    const show = (): void => {
      openTimer = 0;
      if (activeRow !== row) return;
      isOpen = true;
      setOpenFlag(true);
      closeNativeTooltips();
      renderCard();
    };
    const delayMs = getSidebarPreviewConfig().delaySeconds * 1_000;
    if (delayMs > 0) openTimer = window.setTimeout(show, delayMs);
    else show();
  };

  const leaveRow = (row: HTMLElement, relatedTarget: EventTarget | null): void => {
    if (activeRow !== row) return;
    if (relatedTarget instanceof Node && (row.contains(relatedTarget) || cardNode?.contains(relatedTarget))) return;
    scheduleClose();
  };

  const bindRow = (row: SidebarRowHost): RowBinding => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const onEnter = (): void => activateRow(row.element);
    const onLeave = (event: PointerEvent | FocusEvent): void => leaveRow(row.element, event.relatedTarget);

    // Keep Kick's native Radix tooltip or "next" HoverCard closed while ZenX's preview card is open.
    const tooltipFiber = findNativeTooltip(row.fiber);
    const hoverCardStore = findSidebarHoverCardStore(row.fiber);
    const releaseHoverStore = hoverCardStore ? acquireHoverCardSuppression(hoverCardStore) : null;
    const restoreTooltip = tooltipFiber
      ? patchReactRenderer<NativeTooltipProps>(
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

    row.element.addEventListener('pointerenter', onEnter, options);
    row.element.addEventListener('pointerleave', onLeave, options);
    row.element.addEventListener('focusin', onEnter, options);
    row.element.addEventListener('focusout', onLeave, options);

    return {
      channel: row.channel,
      fiber: row.fiber,
      tooltipFiber,
      dispose: (): void => {
        controller.abort();
        restoreTooltip?.();
        releaseHoverStore?.();
        if (activeRow === row.element) hide();
      },
    };
  };

  const syncRows = (): void => {
    const liveElements = new Set<HTMLElement>();
    for (const row of getSidebarRowsSnapshot()) {
      if (!row.channel.isLive) continue;
      liveElements.add(row.element);
      const existing = bindings.get(row.element);
      if (existing && (existing.fiber === row.fiber || existing.fiber.alternate === row.fiber)) {
        const previous = existing.channel;
        existing.channel = row.channel;
        if (activeRow === row.element) {
          const { channel } = row;
          if (previous.channelSlug !== channel.channelSlug) hide();
          else if (
            previous.username !== channel.username ||
            previous.profilePicture !== channel.profilePicture ||
            previous.sessionTitle !== channel.sessionTitle ||
            previous.showViewerCount !== channel.showViewerCount ||
            (channel.showViewerCount && previous.viewerCount !== channel.viewerCount)
          ) {
            renderCard();
          }
        }
        continue;
      }
      existing?.dispose();
      bindings.set(row.element, bindRow(row));
    }

    for (const [element, binding] of bindings) {
      if (liveElements.has(element)) continue;
      binding.dispose();
      bindings.delete(element);
    }
  };

  const stopRows = subscribeSidebarRows(syncRows);
  const stopConfig = subscribePreviewConfig(renderCard);
  syncRows();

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

  return (): void => {
    stopHoverProviders();
    stopConfig();
    stopRows();
    hide();
    windowListeners.abort();
    for (const binding of bindings.values()) binding.dispose();
    bindings.clear();
    hoverCardProviders.clear();
    mount.unmount();
  };
}
