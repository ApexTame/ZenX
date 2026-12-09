import { asRecord } from '~/common/objects';
import { patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { isNativeOnlineRow } from '~/modules/layout/sidebars/core/kickSidebar';

interface PreviewGuardHook {
  value: boolean;
  mediaQuery: string | null;
  dispatch: (next: boolean) => void;
}

function readPreviewGuard(fiber: ReactFiber): PreviewGuardHook | null {
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const queue = asRecord(Reflect.get(hook, 'queue'));
    const dispatch = queue?.dispatch;
    if (typeof hook.memoizedState !== 'boolean' || typeof dispatch !== 'function') continue;
    const deps = asRecord(hook.next?.memoizedState)?.deps;
    return {
      value: typeof queue?.lastRenderedState === 'boolean' ? queue.lastRenderedState : hook.memoizedState,
      mediaQuery: Array.isArray(deps) && typeof deps[0] === 'string' ? deps[0] : null,
      dispatch: dispatch as (next: boolean) => void,
    };
  }
  return null;
}

export function disableNativeSidebarPreviews(): () => void {
  return watchReactComponents<Record<string, unknown>, true>({
    prop: 'slug',
    identify: (fiber) =>
      isNativeOnlineRow(fiber) && 'channelId' in (fiber.memoizedProps ?? {})
        ? { key: 'disable-native-preview', data: true }
        : null,
    hook: (fiber) => {
      const restoreRenderer = patchReactRenderer(
        fiber,
        (original) =>
          function (props) {
            return original.call(this, { ...props, channelId: undefined });
          },
      );

      const guard = readPreviewGuard(fiber);
      if (guard && !guard.value) guard.dispatch(true);

      return (): void => {
        restoreRenderer();
        const current = readPreviewGuard(fiber);
        if (!current) return;
        const expected = current.mediaQuery ? window.matchMedia(current.mediaQuery).matches : false;
        if (current.value !== expected) {
          current.dispatch(expected);
          return;
        }
        // Pulse once so Kick re-renders with channelId restored if a resize already matched the flag.
        const restoredType = fiber.type;
        current.dispatch(!expected);
        requestAnimationFrame(() => {
          if (fiber.type === restoredType) current.dispatch(expected);
        });
      };
    },
  });
}
