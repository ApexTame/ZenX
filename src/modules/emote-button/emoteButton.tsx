import { mountComponent } from '~/modules/mountComponent';
import { findReactComponent, patchReactRenderer, watchReactComponents } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import { getKickRoute } from '~/common/kickRoute';
import { EmoteButton } from '~/modules/emote-button/components/EmoteMenuButton';

export type EmoteButtonPlacement = 'input' | 'below';

function isNativeEmoteButton(fiber: ReactFiber<Record<string, unknown>>): boolean {
  const icon = fiber.memoizedProps?.Icon as { displayName?: string } | undefined;
  return typeof fiber.type === 'function' && icon?.displayName === 'SmileIcon';
}

function replaceNativeEmoteButton(wrapperFiber: ReactFiber): () => void {
  const nativeFiber = findReactComponent(isNativeEmoteButton, wrapperFiber);
  const nativeButton =
    nativeFiber &&
    findReactComponent<Record<string, unknown>>(
      (fiber) => fiber.type === 'button' && fiber.stateNode instanceof HTMLButtonElement,
      nativeFiber,
    )?.stateNode;
  const state = nativeFiber?.memoizedState as ({ queue?: { dispatch?: (value: unknown) => void } } | null) | undefined;
  const dispatch = state?.queue?.dispatch;
  if (!nativeFiber || !(nativeButton instanceof HTMLButtonElement) || typeof dispatch !== 'function') {
    return (): void => undefined;
  }

  const restore = patchReactRenderer(
    nativeFiber,
    (original) =>
      function (props) {
        original.call(this, props);
        return null;
      },
  );
  // Hydration can leave the ref state null. Change it so React applies the patched renderer.
  dispatch((current: HTMLButtonElement | null) => (current === null ? nativeButton : null));

  return (): void => {
    restore();
    dispatch(nativeButton);
  };
}

export function mountEmoteButton(placement: EmoteButtonPlacement): () => void {
  return watchReactComponents<Record<string, unknown>, HTMLElement>({
    identify: (fiber) => {
      if (
        fiber.type !== 'div' ||
        fiber.memoizedProps?.id !== 'chat-input-wrapper' ||
        getKickRoute(window.location.pathname, window.location.search, window.location.hostname).kind === 'unknown' ||
        !(fiber.stateNode instanceof HTMLElement) ||
        (placement === 'input' && !findReactComponent(isNativeEmoteButton, fiber))
      )
        return null;
      return { key: window.location.pathname, data: fiber.stateNode };
    },
    hook: (fiber, wrapper) => {
      const target =
        placement === 'input' ? wrapper : wrapper.parentElement?.parentElement?.lastElementChild?.lastElementChild;
      if (!(target instanceof HTMLElement)) return (): void => undefined;

      const component = mountComponent(
        target,
        <EmoteButton wrapper={wrapper} controls={placement === 'below' ? target : undefined} />,
      );
      const restoreNative = placement === 'input' ? replaceNativeEmoteButton(fiber) : null;
      return (): void => {
        component.unmount();
        restoreNative?.();
      };
    },
  });
}
