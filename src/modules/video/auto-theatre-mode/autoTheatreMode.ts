import { findFiberParent, watchReactHost } from '~/composables/UseReactHook';

export function startAutoTheatreMode(pageDocument: Document = document): () => void {
  const entered = new WeakSet<HTMLElement>();
  return watchReactHost(
    (props, fiber) =>
      props['data-testid'] === 'video-player-theatre-mode' &&
      Boolean(
        findFiberParent<Record<string, unknown>>(
          fiber,
          (parent) =>
            parent.memoizedProps?.['data-theatre'] === false || parent.memoizedProps?.['data-theatre'] === 'false',
          100,
        ),
      ),
    (button, fiber) => {
      const player = findFiberParent<Record<string, unknown>>(
        fiber,
        (parent) => parent.memoizedProps?.['data-theatre'] !== undefined,
        100,
      )?.stateNode;
      if (player instanceof HTMLElement && !entered.has(player)) {
        entered.add(player);
        button.click();
      }
      return (): void => undefined;
    },
    { document: pageDocument, testId: 'video-player-theatre-mode' },
  );
}
