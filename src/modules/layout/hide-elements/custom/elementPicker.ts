import { createElement } from 'react';
import type { ReactFiber } from '~/composables/UseReactHook';
import { mountComponent } from '~/modules/mountComponent';
import {
  collectKickHostFibers,
  extractCustomHiddenCandidate,
  getPickableParentElement,
  isZenxOwnedElement,
  resolvePickableElement,
} from '~/modules/layout/hide-elements/custom/customHiddenElements';
import type { CustomHiddenCandidate } from '~/modules/layout/hide-elements/custom/customHiddenElements';
import { ElementPickerOverlay } from '~/modules/layout/hide-elements/custom/components/ElementPickerOverlay';

const HudDockThresholdPx = 128;
const HostCacheTtlMs = 500;

let stopActivePicker: (() => void) | undefined;

function isInsideHud(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('.zenx-element-picker-hud'));
}

function blockEvent(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

export function stopElementPicker(): void {
  stopActivePicker?.();
}

export function startElementPicker(onFinish: (candidate: CustomHiddenCandidate | null) => void): void {
  stopElementPicker();
  const controller = new AbortController();
  const { signal } = controller;
  const mount = mountComponent(null);
  const childTrail: HTMLElement[] = [];

  let frame = 0;
  let currentCandidate: CustomHiddenCandidate | null = null;
  let lastPointerY = 0;
  let lastDockTop = false;
  let cachedHosts: ReactFiber[] | null = null;
  let cachedHostsAt = 0;

  const getHostFibers = (): ReactFiber[] => {
    const now = performance.now();
    if (!cachedHosts || now - cachedHostsAt > HostCacheTtlMs) {
      cachedHosts = collectKickHostFibers();
      cachedHostsAt = now;
    }
    return cachedHosts;
  };

  const shouldDockTop = (rect?: DOMRect): boolean => {
    const dockThreshold = window.innerHeight - HudDockThresholdPx;
    return (
      lastPointerY > dockThreshold || Boolean(rect && rect.bottom > dockThreshold && rect.top > HudDockThresholdPx)
    );
  };

  const renderOverlay = (): void => {
    if (currentCandidate && !currentCandidate.element.isConnected) currentCandidate = null;
    const element = currentCandidate?.element;
    const rect = element?.getBoundingClientRect();
    const dockTop = shouldDockTop(rect);
    lastDockTop = dockTop;
    mount.render(
      createElement(ElementPickerOverlay, {
        candidate: currentCandidate,
        rect: rect && (rect.width > 0 || rect.height > 0) ? rect : null,
        dockTop,
        canStepParent: Boolean(element && getPickableParentElement(element)),
        canStepChild: childTrail.length > 0,
        onStepParent: stepParent,
        onStepChild: stepChild,
        onConfirm: confirm,
        onCancel: () => finish(null),
      }),
    );
  };

  const scheduleRender = (): void => {
    if (signal.aborted || frame) return;
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      renderOverlay();
    });
  };

  const selectAtPoint = (x: number, y: number): void => {
    const target = document.elementsFromPoint(x, y).find((element) => !isZenxOwnedElement(element));
    const element = resolvePickableElement(target ?? null);
    if (element !== currentCandidate?.element) {
      childTrail.length = 0;
      currentCandidate = element ? extractCustomHiddenCandidate(element, getHostFibers()) : null;
      scheduleRender();
      return;
    }
    if (shouldDockTop(currentCandidate?.element.getBoundingClientRect()) !== lastDockTop) scheduleRender();
  };

  const stepParent = (): void => {
    if (!currentCandidate) return;
    const { element } = currentCandidate;
    for (let parent = getPickableParentElement(element); parent; parent = getPickableParentElement(parent)) {
      const candidate = extractCustomHiddenCandidate(parent, getHostFibers());
      if (!candidate) continue;
      childTrail.push(element);
      currentCandidate = candidate;
      scheduleRender();
      return;
    }
  };

  const stepChild = (): void => {
    let next: HTMLElement | undefined;
    while ((next = childTrail.pop())) {
      const candidate = extractCustomHiddenCandidate(next, getHostFibers());
      if (!candidate) continue;
      currentCandidate = candidate;
      break;
    }
    scheduleRender();
  };

  const cleanup = (): void => {
    stopActivePicker = undefined;
    controller.abort();
    window.cancelAnimationFrame(frame);
    document.documentElement.classList.remove('zenx-element-picking');
    mount.unmount();
  };

  const finish = (candidate: CustomHiddenCandidate | null): void => {
    if (signal.aborted) return;
    cleanup();
    onFinish(candidate);
  };

  const confirm = (): void => {
    if (currentCandidate?.element.isConnected) finish(currentCandidate);
  };

  const capture = { capture: true, signal };
  window.addEventListener(
    'pointermove',
    (event) => {
      if (isInsideHud(event.target)) return;
      lastPointerY = event.clientY;
      selectAtPoint(event.clientX, event.clientY);
    },
    { ...capture, passive: true },
  );
  const blockPageClick = (event: Event): void => {
    if (!isInsideHud(event.target)) blockEvent(event);
  };
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'contextmenu']) {
    window.addEventListener(type, blockPageClick, capture);
  }
  window.addEventListener(
    'click',
    (event) => {
      if (isInsideHud(event.target)) return;
      blockEvent(event);
      if (event.button !== 0) return;
      if (!currentCandidate?.element.isConnected) selectAtPoint(event.clientX, event.clientY);
      confirm();
    },
    capture,
  );
  window.addEventListener(
    'wheel',
    (event) => {
      if (isInsideHud(event.target) || !currentCandidate) return;
      blockEvent(event);
      if (event.deltaY < 0) stepParent();
      else if (event.deltaY > 0) stepChild();
    },
    { ...capture, passive: false },
  );
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') {
        blockEvent(event);
        finish(null);
      } else if (event.key === 'ArrowUp') {
        blockEvent(event);
        stepParent();
      } else if (event.key === 'ArrowDown') {
        blockEvent(event);
        stepChild();
      } else if (event.key === 'Enter' && currentCandidate && !isInsideHud(event.target)) {
        blockEvent(event);
        confirm();
      }
    },
    capture,
  );
  const refreshSelection = (): void => {
    if (currentCandidate) scheduleRender();
  };
  window.addEventListener('scroll', refreshSelection, { ...capture, passive: true });
  window.addEventListener('resize', refreshSelection, { passive: true, signal });

  stopActivePicker = cleanup;
  document.documentElement.classList.add('zenx-element-picking');
  renderOverlay();
}
