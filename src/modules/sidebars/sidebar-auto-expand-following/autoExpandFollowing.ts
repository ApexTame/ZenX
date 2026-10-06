import { findFiberParent, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

function followingLimit(fiber: ReactFiber): number | null {
  if (typeof fiber.type !== 'function') return null;
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const queue = Reflect.get(hook, 'queue') as { dispatch?: unknown } | undefined;
    if (typeof hook.memoizedState === 'number' && typeof queue?.dispatch === 'function') return hook.memoizedState;
  }
  return null;
}

export function startAutoExpandFollowing(pageDocument: Document = document): () => void {
  const progress = new WeakMap<ReactFiber, { limit: number; paused: boolean }>();

  return watchReactComponents<Record<string, unknown>, { button: HTMLElement; owner: ReactFiber; limit: number }>({
    document: pageDocument,
    identify: (fiber) => {
      if (
        fiber.type !== 'button' ||
        fiber.memoizedProps?.['data-testid'] !== 'sidebar-show-more-following' ||
        fiber.memoizedProps.disabled === true ||
        !(fiber.stateNode instanceof HTMLElement) ||
        fiber.stateNode.getClientRects().length === 0
      )
        return null;
      const owner = findFiberParent(fiber.return, (parent) => followingLimit(parent) !== null);
      const limit = owner && followingLimit(owner);
      return owner && limit !== null ? { key: String(limit), data: { button: fiber.stateNode, owner, limit } } : null;
    },
    hook: (_fiber, { button, owner, limit }) => {
      const previous = progress.get(owner) ?? (owner.alternate && progress.get(owner.alternate));
      const paused = Boolean(previous?.paused || (previous && limit <= previous.limit));
      const state = { limit, paused };
      progress.set(owner, state);
      if (owner.alternate) progress.set(owner.alternate, state);
      // Let Kick reveal rows and fetch each next page. A manual Show Less stops automatic expansion.
      if (!paused && (!previous || limit > previous.limit)) button.click();
      return (): void => undefined;
    },
  });
}
