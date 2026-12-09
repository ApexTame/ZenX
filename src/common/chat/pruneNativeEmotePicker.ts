import { asRecord } from '~/common/objects';
import { patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber, ReactHook } from '~/composables/UseReactHook';

type SetExpandedPanelId = (value: string | null) => void;

interface ExpandedPanelStoreHook {
  getSelection: () => unknown;
  storeHook: ReactHook;
  syncStoreInst: { value: unknown; getSnapshot: () => unknown };
}

interface TrackedOwner {
  renderer: unknown;
  revision: number;
}

const EmotePickerPanelId = 'chat-emotes-picker-panel';
const EmotePickerExpandedId = 'chat_emotes_picker';
const RerenderSentinel = Symbol('zenx-emote-picker-rerender');

function findSetExpandedPanelId(fiber: ReactFiber): SetExpandedPanelId | null {
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const value = hook.memoizedState;
    if (typeof value === 'function' && /\{\s*expandedPanelId\s*:/.test(value.toString())) {
      return value as SetExpandedPanelId;
    }
  }
  return null;
}

function getLiveOwnerFiber(fiber: ReactFiber): ReactFiber {
  let root = fiber;
  while (root.return) root = root.return;
  const active = (root.stateNode as { current?: ReactFiber } | null)?.current;
  return active && active !== root && fiber.alternate ? fiber.alternate : fiber;
}

/**
 * Locate Kick's `useSyncExternalStoreWithSelector` hook pair for `expandedPanelId`.
 * Its `useMemo` hook holds `[[getSelection, getServerSelection], [getSnapshot, getServerSnapshot, selector, isEqual]]`,
 * and the following `useSyncExternalStore` hook holds React's `{ value, getSnapshot }` instance in `queue`.
 */
function findExpandedPanelStoreHook(fiber: ReactFiber): ExpandedPanelStoreHook | null {
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const memo = hook.memoizedState;
    if (!Array.isArray(memo) || memo.length !== 2) continue;
    const [selectors, deps] = memo;
    if (!Array.isArray(selectors) || typeof selectors[0] !== 'function') continue;
    if (!Array.isArray(deps) || deps.length < 3 || typeof deps[2] !== 'function') continue;
    if (!/\.expandedPanelId\b/.test(deps[2].toString())) continue;

    const storeHook = hook.next;
    const queue = asRecord(storeHook?.queue);
    if (!storeHook || !queue || !('value' in queue) || typeof queue.getSnapshot !== 'function') continue;

    return {
      getSelection: selectors[0] as () => unknown,
      storeHook,
      syncStoreInst: queue as { value: unknown; getSnapshot: () => unknown },
    };
  }
  return null;
}

/**
 * Request a single committed re-render of the emote picker owner without changing Kick's `expandedPanelId`.
 * Invalidating only this fiber's `useSyncExternalStore` snapshot cache and previous memoized snapshot
 * before calling `setExpandedPanelId(current)` notifies Zustand with the unchanged panel ID, so React
 * re-renders and commits this owner alone while every other panel remains untouched.
 */
function triggerOwnerRerender(owner: ReactFiber): (() => void) | null {
  const liveOwner = getLiveOwnerFiber(owner);
  const setExpandedPanelId = findSetExpandedPanelId(liveOwner);
  const panelHook = findExpandedPanelStoreHook(liveOwner);
  if (!setExpandedPanelId || !panelHook) return null;

  let current: unknown;
  try {
    current = panelHook.getSelection();
  } catch {
    return null;
  }
  if (current !== null && typeof current !== 'string') return null;
  if (current === EmotePickerExpandedId) return null;

  const { storeHook, syncStoreInst } = panelHook;
  const previousInstValue = syncStoreInst.value;
  const previousMemoizedState = storeHook.memoizedState;
  const restoreMemoizedState = (): void => {
    if (storeHook.memoizedState === RerenderSentinel) {
      storeHook.memoizedState = previousMemoizedState;
    }
  };

  syncStoreInst.value = RerenderSentinel;
  storeHook.memoizedState = RerenderSentinel;
  try {
    setExpandedPanelId(current);
  } catch {
    restoreMemoizedState();
    return null;
  } finally {
    syncStoreInst.value = previousInstValue;
  }

  return restoreMemoizedState;
}

function isClosedPanelElement(element: unknown): boolean {
  const outer = asRecord(element);
  const outerProps = asRecord(outer?.props);
  const inner = asRecord(outerProps?.children);
  const innerProps = asRecord(inner?.props);
  return innerProps?.expanded === false;
}

function isEmotePickerOwner(fiber: ReactFiber): boolean {
  if (typeof fiber.type !== 'function') return false;
  const child = fiber.child;
  return Boolean(child && (child.memoizedProps as { id?: string } | null)?.id === EmotePickerPanelId);
}

/**
 * Kick mounts its entire native emote picker (~1,900 DOM nodes / ~8,800 React fibers)
 * inside #chatroom-footer at height: 0 even when closed, causing severe Blink :has()
 * style-invalidation lag on every keystroke. Watch and prune its owner component across
 * late mounts, renderer resets, and replacements while keeping its hooks intact so opening
 * Kick's native picker still works if triggered.
 */
export function watchClosedNativeEmotePicker(pageDocument: Document = document): () => void {
  const trackedOwners = new WeakMap<ReactFiber, TrackedOwner>();

  return watchReactComponents<object, { owner: ReactFiber; tracked: TrackedOwner }>({
    document: pageDocument,
    filter: 'function',
    identify: (fiber) => {
      let tracked = trackedOwners.get(fiber) ?? (fiber.alternate ? trackedOwners.get(fiber.alternate) : undefined);
      if (!tracked) {
        if (!isEmotePickerOwner(fiber)) return null;
        tracked = { renderer: fiber.type, revision: 0 };
      } else if (tracked.renderer !== fiber.type) {
        // Kick can reset the component renderer without replacing the fiber.
        tracked.revision += 1;
        tracked.renderer = fiber.type;
      }
      trackedOwners.set(fiber, tracked);
      if (fiber.alternate) trackedOwners.set(fiber.alternate, tracked);
      return { key: `native-emote-picker:${tracked.revision}`, data: { owner: fiber, tracked } };
    },
    hook: (_fiber, { owner, tracked }) => {
      const revision = tracked.revision;
      let restorePendingSnapshot: (() => void) | null = null;
      const restore = patchReactRenderer(
        owner,
        (original) =>
          function zenxPrunedEmotePicker(this: unknown, props) {
            const element = original.call(this, props);
            restorePendingSnapshot?.();
            restorePendingSnapshot = null;
            return isClosedPanelElement(element) ? null : element;
          },
      );

      tracked.renderer = owner.type;
      trackedOwners.set(owner, tracked);
      if (owner.alternate) trackedOwners.set(owner.alternate, tracked);

      if (owner.child) {
        restorePendingSnapshot = triggerOwnerRerender(owner);
      }

      return (): void => {
        restorePendingSnapshot?.();
        restorePendingSnapshot = null;
        if (trackedOwners.get(owner) === tracked && tracked.revision === revision) {
          trackedOwners.delete(owner);
          if (owner.alternate && trackedOwners.get(owner.alternate) === tracked) {
            trackedOwners.delete(owner.alternate);
          }
        }
        restore();
      };
    },
  });
}
