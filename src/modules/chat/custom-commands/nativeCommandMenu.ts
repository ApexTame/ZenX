import { findFiberParent, getReactFiber, watchReactHost } from '~/composables/UseReactHook';
import { getChatHostFiber, getChatSuggestionPanel } from '~/common/chat/chatHost';

function rowState(element: HTMLElement): { empty?: boolean; highlighted?: boolean } | null {
  const owner = findFiberParent<{ empty?: boolean; highlighted?: boolean }>(
    getReactFiber(element),
    (fiber) =>
      typeof fiber.type === 'function' &&
      (typeof fiber.memoizedProps?.highlighted === 'boolean' || fiber.memoizedProps?.empty === true),
    2,
  );
  if (!owner) return null;
  let root = owner;
  while (root.return) root = root.return;
  const active = (root.stateNode as { current?: typeof root } | null)?.current;
  return (active && active !== root ? owner.alternate : owner)?.memoizedProps ?? owner.memoizedProps;
}

/** Kick owns the panel, selection and animation; ZenX contributes only its command rows. */
export function nativeCommandMenu(list: HTMLElement) {
  const set = (field: 'expandedPanelId' | 'highlightedCommandIndex', value: string | number): void => {
    let fiber = getReactFiber(list);
    for (let depth = 0; fiber && depth < 16; depth += 1, fiber = fiber.return) {
      for (let hook = fiber.memoizedState; hook; hook = hook.next) {
        const action = hook.memoizedState;
        if (typeof action === 'function' && new RegExp(`\\{\\s*${field}\\s*:`).test(action.toString())) {
          action(value);
          return;
        }
      }
    }
  };
  return {
    show: (): void => set('expandedPanelId', 'command_suggestion_list'),
    select: (index: number): void => set('highlightedCommandIndex', index),
    rows: (): HTMLElement[] =>
      [...list.children].filter(
        (row): row is HTMLElement =>
          row instanceof HTMLElement && !row.classList.contains('zenx-command-group') && rowState(row)?.empty !== true,
      ),
    selected: (row: HTMLElement): boolean => rowState(row)?.highlighted === true,
  };
}

export function watchCommandList(host: HTMLElement, attach: (list: HTMLElement) => () => void): () => void {
  return watchReactHost(
    (_props, fiber) =>
      fiber.type === 'ul' && Boolean(getChatHostFiber(host)) && Boolean(getChatSuggestionPanel(fiber, host, 'command')),
    (list) => {
      const restoreEmpty = watchReactHost(
        (_props, fiber) =>
          fiber.type === 'li' &&
          fiber.stateNode instanceof HTMLElement &&
          list.contains(fiber.stateNode) &&
          rowState(fiber.stateNode)?.empty === true,
        (row) => {
          const wasHidden = row.hidden;
          row.hidden = true;
          return (): void => {
            row.hidden = wasHidden;
          };
        },
        { document: host.ownerDocument, tag: 'li' },
      );
      const detach = attach(list);
      return (): void => {
        detach();
        restoreEmpty();
      };
    },
    { document: host.ownerDocument, tag: 'ul' },
  );
}
