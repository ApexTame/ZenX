import { asRecord } from '~/common/objects';
import { patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

type SetExpandedPanelId = (value: string | null) => void;

const PruneProbePanelId = '__zenx_prune__';

function findSetExpandedPanelId(fiber: ReactFiber): SetExpandedPanelId | null {
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const value = hook.memoizedState;
    if (typeof value === 'function' && /\{\s*expandedPanelId\s*:/.test(value.toString())) {
      return value as SetExpandedPanelId;
    }
  }
  return null;
}

function readActivePanelId(fiber: ReactFiber): string | null {
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    if (typeof hook.memoizedState === 'string') return hook.memoizedState;
  }
  return null;
}

function getLiveOwnerFiber(fiber: ReactFiber): ReactFiber {
  let root = fiber;
  while (root.return) root = root.return;
  const active = (root.stateNode as { current?: ReactFiber } | null)?.current;
  return active && active !== root && fiber.alternate ? fiber.alternate : fiber;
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
  return Boolean(child && (child.memoizedProps as { id?: string } | null)?.id === 'chat-emotes-picker-panel');
}

function hasVisibleSiblingPanel(panelElement: HTMLElement): boolean {
  const footer = panelElement.closest('#chatroom-footer');
  if (!footer) return false;
  for (const panel of footer.querySelectorAll<HTMLElement>('[id$="-panel"]')) {
    if (panel.getBoundingClientRect().height > 0) return true;
  }
  return false;
}

/**
 * Kick mounts its entire native emote picker (~1,900 DOM nodes / ~8,800 React fibers)
 * inside #chatroom-footer at height: 0 even when closed, causing severe Blink :has()
 * style-invalidation lag on every keystroke. Watch and prune its owner component across
 * late mounts and replacements while keeping its hooks intact so opening Kick's native
 * picker still works if triggered.
 */
export function watchClosedNativeEmotePicker(pageDocument: Document = document): () => void {
  const prunedOwners = new WeakSet<ReactFiber>();

  return watchReactComponents<object, ReactFiber>({
    document: pageDocument,
    filter: 'function',
    identify: (fiber) => {
      const tracked = prunedOwners.has(fiber) || Boolean(fiber.alternate && prunedOwners.has(fiber.alternate));
      if (!tracked && !isEmotePickerOwner(fiber)) return null;
      return { key: 'native-emote-picker', data: fiber };
    },
    hook: (_fiber, owner) => {
      prunedOwners.add(owner);
      if (owner.alternate) prunedOwners.add(owner.alternate);

      const panelHost = owner.child?.child;
      const panelElement = panelHost?.stateNode instanceof HTMLElement ? panelHost.stateNode : null;

      const restore = patchReactRenderer(
        owner,
        (original) =>
          function zenxPrunedEmotePicker(this: unknown, props) {
            const element = original.call(this, props);
            return isClosedPanelElement(element) ? null : element;
          },
      );

      let resetTimer = 0;
      const liveOwner = getLiveOwnerFiber(owner);
      const setExpandedPanelId = findSetExpandedPanelId(liveOwner);
      // Only trigger an initial prune render when no native panel (e.g. command list or settings) is open.
      if (
        setExpandedPanelId &&
        panelElement &&
        panelElement.getBoundingClientRect().height === 0 &&
        readActivePanelId(liveOwner) === null &&
        !hasVisibleSiblingPanel(panelElement)
      ) {
        setExpandedPanelId(PruneProbePanelId);
        resetTimer = window.setTimeout(() => {
          resetTimer = 0;
          if (readActivePanelId(getLiveOwnerFiber(owner)) === PruneProbePanelId) {
            setExpandedPanelId(null);
          }
        }, 0);
      }

      return (): void => {
        if (resetTimer) {
          window.clearTimeout(resetTimer);
          resetTimer = 0;
          if (setExpandedPanelId && readActivePanelId(getLiveOwnerFiber(owner)) === PruneProbePanelId) {
            setExpandedPanelId(null);
          }
        }
        prunedOwners.delete(owner);
        if (owner.alternate) prunedOwners.delete(owner.alternate);
        restore();
      };
    },
  });
}
