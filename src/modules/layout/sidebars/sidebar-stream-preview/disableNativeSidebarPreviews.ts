import { patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { isNativeOnlineRow } from '~/modules/layout/sidebars/nativeSidebar';

interface BooleanStateHook {
  value: boolean;
  mediaQuery: string | null;
  dispatch: (update: boolean) => void;
}

function findPreviewGuardHook(fiber: ReactFiber): BooleanStateHook | null {
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const queue = Reflect.get(hook, 'queue') as
      { dispatch?: (update: boolean) => void; lastRenderedState?: unknown } | undefined;
    if (typeof hook.memoizedState !== 'boolean' || typeof queue?.dispatch !== 'function') continue;
    const effectDeps = (hook.next?.memoizedState as { deps?: unknown } | null)?.deps;
    const mediaQuery = Array.isArray(effectDeps) && typeof effectDeps[0] === 'string' ? effectDeps[0] : null;
    return {
      value: typeof queue.lastRenderedState === 'boolean' ? queue.lastRenderedState : hook.memoizedState,
      mediaQuery,
      dispatch: queue.dispatch,
    };
  }
  return null;
}

export function disableNativeSidebarPreviews(): () => void {
  return watchReactComponents<Record<string, unknown>, true>({
    identify: (fiber) =>
      isNativeOnlineRow(fiber) && 'channelId' in (fiber.memoizedProps ?? {})
        ? { key: 'disable-native-preview', data: true }
        : null,
    hook: (fiber) => {
      let active = true;
      let restoreFrame = 0;
      const restore = patchReactRenderer(
        fiber,
        (original) =>
          function (props) {
            return original.call(this, { ...props, channelId: undefined });
          },
      );
      const guard = findPreviewGuardHook(fiber);
      if (guard && !guard.value) guard.dispatch(true);

      return (): void => {
        active = false;
        if (restoreFrame) cancelAnimationFrame(restoreFrame);
        restore();
        const current = findPreviewGuardHook(fiber);
        if (!current) return;
        const target = current.mediaQuery ? window.matchMedia(current.mediaQuery).matches : false;
        if (current.value !== target) {
          current.dispatch(target);
          return;
        }
        // If a resize already synchronized the hook while patched, pulse once so Kick re-renders with channelId.
        current.dispatch(!target);
        restoreFrame = requestAnimationFrame(() => {
          if (!active) current.dispatch(target);
        });
      };
    },
  });
}
