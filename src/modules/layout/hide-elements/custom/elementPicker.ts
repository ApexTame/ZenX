import { createElement } from 'react';
import type { ReactFiber } from '~/composables/UseReactHook';
import { ElementPickerOverlay } from '~/modules/layout/hide-elements/custom/components/ElementPickerOverlay';
import {
  addCustomHiddenRule,
  collectKickHostFibers,
  extractCustomHiddenCandidate,
  getPickableParentElement,
  getRuleSignature,
  isZenxOwnedElement,
  resolvePickableElement,
} from '~/modules/layout/hide-elements/custom/customHiddenElements';
import type { CustomHiddenCandidate } from '~/modules/layout/hide-elements/custom/customHiddenElements';
import { mountComponent } from '~/modules/mountComponent';

const HudDockMarginPx = 112;
const HostCacheTtlMs = 500;
const DoubleClickThresholdMs = 400;

let stopActivePicker: (() => void) | undefined;

function getTargetElement(target: EventTarget | null): Element | null {
  if (target instanceof Element) return target;
  if (target instanceof Node) return target.parentElement;
  return null;
}

function isInsideHud(target: EventTarget | null): boolean {
  return Boolean(getTargetElement(target)?.closest('.zenx-picker-hud'));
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
  let saving = false;
  let saveFailed = false;
  let locked = false;
  let dockTop = false;
  let lastClickedElement: HTMLElement | null = null;
  let lastClickAt = 0;
  let cachedHosts: ReactFiber[] | null = null;
  let cachedHostsAt = 0;

  const getHostFibers = (refresh = false): ReactFiber[] => {
    const now = performance.now();
    if (refresh || !cachedHosts || now - cachedHostsAt > HostCacheTtlMs) {
      cachedHosts = collectKickHostFibers();
      cachedHostsAt = now;
    }
    return cachedHosts;
  };

  // Only dock at the top when the highlighted element overlaps the bottom HUD without covering the top.
  const computeDockTop = (rect?: DOMRect): boolean => {
    if (!rect) return false;
    const bottomEdge = window.innerHeight - HudDockMarginPx;
    return rect.bottom > bottomEdge && rect.top > HudDockMarginPx;
  };

  const clearSelection = (): void => {
    currentCandidate = null;
    saveFailed = false;
    childTrail.length = 0;
    locked = false;
    lastClickedElement = null;
    lastClickAt = 0;
  };

  const renderOverlay = (): void => {
    if (currentCandidate && !currentCandidate.element.isConnected) clearSelection();
    const element = currentCandidate?.element;
    const rect = element?.getBoundingClientRect();
    if (!locked) dockTop = computeDockTop(rect);

    mount.render(
      createElement(ElementPickerOverlay, {
        candidate: currentCandidate,
        rect: rect && (rect.width > 0 || rect.height > 0) ? rect : null,
        locked,
        dockTop,
        saving,
        saveFailed,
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

  const selectAtPoint = (x: number, y: number, forceRender = false): void => {
    const target = document.elementsFromPoint(x, y).find((element) => !isZenxOwnedElement(element));
    const element = resolvePickableElement(target ?? null);
    if (element !== currentCandidate?.element) {
      childTrail.length = 0;
      saveFailed = false;
      currentCandidate = element ? extractCustomHiddenCandidate(element, getHostFibers()) : null;
      if (!currentCandidate) clearSelection();
      scheduleRender();
      return;
    }
    if (forceRender || (!locked && computeDockTop(currentCandidate?.element.getBoundingClientRect()) !== dockTop)) {
      scheduleRender();
    }
  };

  const stepParent = (): void => {
    if (saving || !currentCandidate) return;
    const { element } = currentCandidate;
    for (let parent = getPickableParentElement(element); parent; parent = getPickableParentElement(parent)) {
      const candidate = extractCustomHiddenCandidate(parent, getHostFibers());
      if (!candidate) continue;
      childTrail.push(element);
      saveFailed = false;
      currentCandidate = candidate;
      scheduleRender();
      return;
    }
  };

  const stepChild = (): void => {
    if (saving) return;
    let next: HTMLElement | undefined;
    while ((next = childTrail.pop())) {
      const candidate = extractCustomHiddenCandidate(next, getHostFibers());
      if (!candidate) continue;
      saveFailed = false;
      currentCandidate = candidate;
      break;
    }
    scheduleRender();
  };

  const cleanup = (): void => {
    stopActivePicker = undefined;
    controller.abort();
    window.cancelAnimationFrame(frame);
    document.documentElement.classList.remove('zenx-picking');
    mount.unmount();
  };

  const finish = (candidate: CustomHiddenCandidate | null): void => {
    if (signal.aborted) return;
    cleanup();
    onFinish(candidate);
  };

  const confirm = (): void => {
    if (signal.aborted || saving || !currentCandidate) return;
    const next = extractCustomHiddenCandidate(currentCandidate.element, getHostFibers(true));
    if (
      next &&
      next.matchCount === currentCandidate.matchCount &&
      getRuleSignature(next.rule) === getRuleSignature(currentCandidate.rule)
    ) {
      saving = true;
      saveFailed = false;
      locked = true;
      scheduleRender();
      addCustomHiddenRule(next.rule).then(
        () => finish(next),
        () => {
          saving = false;
          saveFailed = true;
          scheduleRender();
        },
      );
      return;
    }
    // A recycled host or a changed match count needs a fresh confirmation.
    clearSelection();
    currentCandidate = next;
    locked = Boolean(next);
    renderOverlay();
  };

  const capture = { capture: true, signal };

  window.addEventListener(
    'pointermove',
    (event) => {
      if (locked || saving || isInsideHud(event.target)) return;
      selectAtPoint(event.clientX, event.clientY);
    },
    { ...capture, passive: true },
  );

  const blockPagePointer = (event: Event): void => {
    if (!isInsideHud(event.target)) blockEvent(event);
  };
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'contextmenu']) {
    window.addEventListener(type, blockPagePointer, capture);
  }

  window.addEventListener(
    'click',
    (event) => {
      if (isInsideHud(event.target)) return;
      blockEvent(event);
      if (saving || event.button !== 0) return;

      const previousElement = currentCandidate?.element ?? null;
      selectAtPoint(event.clientX, event.clientY, true);
      const selectedElement = currentCandidate?.element ?? null;
      if (!selectedElement?.isConnected) return;

      const now = performance.now();
      const isDoubleClick =
        locked &&
        selectedElement === previousElement &&
        selectedElement === lastClickedElement &&
        (event.detail >= 2 || now - lastClickAt <= DoubleClickThresholdMs);

      if (isDoubleClick) {
        // Swallow the trailing dblclick that fires right after the second click unmounts the picker.
        const swallowDblClick = (dblEvent: Event): void => blockEvent(dblEvent);
        window.addEventListener('dblclick', swallowDblClick, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('dblclick', swallowDblClick, true), 100);
        confirm();
        return;
      }

      // First click locks the target so the user can use HUD controls; double-clicking hides immediately.
      locked = true;
      lastClickedElement = selectedElement;
      lastClickAt = now;
      dockTop = computeDockTop(selectedElement.getBoundingClientRect());
      renderOverlay();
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
        if (!event.repeat) confirm();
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
  document.documentElement.classList.add('zenx-picking');
  renderOverlay();
}
