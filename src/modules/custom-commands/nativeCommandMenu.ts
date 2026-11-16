import { findFiberParent, getReactFiber } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

interface NativeCommandRow {
  highlighted?: boolean;
  empty?: boolean;
}

function getRowProps(row: HTMLElement): NativeCommandRow | null {
  const fiber = findFiberParent<NativeCommandRow>(
    getReactFiber(row),
    (fiber) =>
      typeof fiber.type === 'function' &&
      (typeof fiber.memoizedProps?.highlighted === 'boolean' || fiber.memoizedProps?.empty === true),
    2,
  );
  if (!fiber) return null;
  let root: ReactFiber = fiber;
  while (root.return) root = root.return;
  const current = (root.stateNode as { current?: ReactFiber } | null)?.current;
  return (current && current !== root ? fiber.alternate : fiber)?.memoizedProps ?? fiber.memoizedProps;
}

export function getNativeCommandRows(list: HTMLElement, root: HTMLElement | null): HTMLElement[] {
  return Array.from(list.children).filter(
    (element): element is HTMLElement =>
      element instanceof HTMLElement && element !== root && getRowProps(element)?.empty !== true,
  );
}

export function isNativeCommandHighlighted(row: HTMLElement): boolean {
  return getRowProps(row)?.highlighted === true;
}

export function setNativeCommandIndex(list: HTMLElement, index: number | null): void {
  // Kick's command store action is exposed as a selected value in the native panel's hooks.
  // Match its named state field rather than a hook position or a rendered utility class.
  const owner = findFiberParent(
    getReactFiber(list),
    (fiber) => {
      if (typeof fiber.type !== 'function') return false;
      for (let hook = fiber.memoizedState; hook; hook = hook.next) {
        const action = hook.memoizedState;
        if (typeof action === 'function' && /\{\s*highlightedCommandIndex\s*:/u.test(action.toString())) return true;
      }
      return false;
    },
    12,
  );
  for (let hook = owner?.memoizedState; hook; hook = hook.next) {
    const action = hook.memoizedState;
    if (typeof action !== 'function' || !/\{\s*highlightedCommandIndex\s*:/u.test(action.toString())) continue;
    action(index ?? -1);
    return;
  }
}

/** Expand Kick's existing panel when local help has no native command match. */
export function openNativeCommandPanel(list: HTMLElement | null): void {
  if (!list) return;
  const owner = findFiberParent(
    getReactFiber(list),
    (fiber) => {
      for (let hook = fiber.memoizedState; hook; hook = hook.next) {
        const action = hook.memoizedState;
        if (typeof action === 'function' && /\{\s*expandedPanelId\s*:/u.test(action.toString())) return true;
      }
      return false;
    },
    12,
  );
  for (let hook = owner?.memoizedState; hook; hook = hook.next) {
    const action = hook.memoizedState;
    if (typeof action === 'function' && /\{\s*expandedPanelId\s*:/u.test(action.toString())) {
      action('command_suggestion_list');
      return;
    }
  }
}
