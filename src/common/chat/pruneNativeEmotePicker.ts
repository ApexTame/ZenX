import { getKickRoute } from '~/common/kickRoute';
import { asRecord } from '~/common/objects';
import { patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber, ReactHook } from '~/composables/UseReactHook';

type SetExpandedPanelId = (value: string | null) => void;

interface ExpandedPanelBinding {
  setExpandedPanelId: SetExpandedPanelId;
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
const SetExpandedPanelPattern = /\{\s*expandedPanelId\s*:/;
const ExpandedPanelSelectorPattern = /\.expandedPanelId\b/;

function getLiveOwnerFiber(fiber: ReactFiber): ReactFiber {
  let root = fiber;
  while (root.return) root = root.return;
  const active = (root.stateNode as { current?: ReactFiber } | null)?.current;
  return active && active !== root && fiber.alternate ? fiber.alternate : fiber;
}

/**
 * Locate Kick's `expandedPanelId` store hooks in a single pass:
 * - the `useSyncExternalStoreWithSelector` `useMemo` + store snapshot hook pair (`queue: { value, getSnapshot }`)
 * - the `setExpandedPanelId` action function
 */
function findExpandedPanelBinding(fiber: ReactFiber): ExpandedPanelBinding | null {
  let setExpandedPanelId: SetExpandedPanelId | null = null;
  let getSelection: (() => unknown) | null = null;
  let storeHook: ReactHook | null = null;
  let syncStoreInst: { value: unknown; getSnapshot: () => unknown } | null = null;

  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const value = hook.memoizedState;
    if (!setExpandedPanelId && typeof value === 'function' && SetExpandedPanelPattern.test(value.toString())) {
      setExpandedPanelId = value as SetExpandedPanelId;
      if (storeHook) break;
      continue;
    }

    if (storeHook || !Array.isArray(value) || value.length !== 2) continue;
    const [selectors, deps] = value;
    if (!Array.isArray(selectors) || typeof selectors[0] !== 'function') continue;
    if (!Array.isArray(deps) || deps.length < 3 || typeof deps[2] !== 'function') continue;
    if (!ExpandedPanelSelectorPattern.test(deps[2].toString())) continue;

    const nextHook = hook.next;
    const queue = asRecord(nextHook?.queue);
    if (!nextHook || !queue || !('value' in queue) || typeof queue.getSnapshot !== 'function') continue;

    getSelection = selectors[0] as () => unknown;
    storeHook = nextHook;
    syncStoreInst = queue as { value: unknown; getSnapshot: () => unknown };
    if (setExpandedPanelId) break;
  }

  return setExpandedPanelId && getSelection && storeHook && syncStoreInst
    ? { setExpandedPanelId, getSelection, storeHook, syncStoreInst }
    : null;
}

/**
 * Request a single committed re-render of the emote picker owner without changing Kick's `expandedPanelId`.
 * Invalidating only this fiber's `useSyncExternalStore` snapshot cache and previous memoized snapshot
 * before calling `setExpandedPanelId(current)` notifies Zustand with the unchanged panel ID, so React
 * re-renders and commits this owner alone while every other panel remains untouched.
 */
function triggerOwnerRerender(owner: ReactFiber): (() => void) | null {
  const binding = findExpandedPanelBinding(getLiveOwnerFiber(owner));
  if (!binding) return null;

  let current: unknown;
  try {
    current = binding.getSelection();
  } catch {
    return null;
  }
  if ((current !== null && typeof current !== 'string') || current === EmotePickerExpandedId) return null;

  const { setExpandedPanelId, storeHook, syncStoreInst } = binding;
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

  const remember = (fiber: ReactFiber, tracked: TrackedOwner): void => {
    trackedOwners.set(fiber, tracked);
    if (fiber.alternate) trackedOwners.set(fiber.alternate, tracked);
  };

  const forgetIfCurrent = (fiber: ReactFiber, tracked: TrackedOwner, revision: number): void => {
    if (trackedOwners.get(fiber) !== tracked || tracked.revision !== revision) return;
    trackedOwners.delete(fiber);
    if (fiber.alternate && trackedOwners.get(fiber.alternate) === tracked) {
      trackedOwners.delete(fiber.alternate);
    }
  };

  return watchReactComponents<object, { owner: ReactFiber; tracked: TrackedOwner }>({
    document: pageDocument,
    filter: 'function',
    enabled: () =>
      getKickRoute(pageDocument.location.pathname, pageDocument.location.search, pageDocument.location.hostname)
        .kind !== 'unknown',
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
      remember(fiber, tracked);
      return { key: `native-emote-picker:${tracked.revision}`, data: { owner: fiber, tracked } };
    },
    hook: (_fiber, { owner, tracked }) => {
      const { revision } = tracked;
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
      remember(owner, tracked);

      if (owner.child) {
        restorePendingSnapshot = triggerOwnerRerender(owner);
      }

      return (): void => {
        restorePendingSnapshot?.();
        restorePendingSnapshot = null;
        forgetIfCurrent(owner, tracked, revision);
        restore();
      };
    },
  });
}
