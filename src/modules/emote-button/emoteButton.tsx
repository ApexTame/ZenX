import { mountComponent } from '~/modules/mountComponent';
import {
  findFiberParent,
  findReactComponent,
  getReactHost,
  patchReactRenderer,
  watchReactComponents,
} from '~/composables/UseReactHook';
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
  const ids = new WeakMap<Node, number>();
  let nextId = 0;
  const id = (node: Node | null): number => {
    if (!node) return -1;
    const value = ids.get(node) ?? nextId++;
    ids.set(node, value);
    return value;
  };
  return watchReactComponents<
    Record<string, unknown>,
    { wrapper: HTMLElement; target: HTMLElement; settings: HTMLElement | null }
  >({
    identify: (fiber) => {
      if (
        fiber.type !== 'div' ||
        fiber.memoizedProps?.id !== 'chat-input-wrapper' ||
        getKickRoute(window.location.pathname, window.location.search, window.location.hostname).kind === 'unknown' ||
        !(fiber.stateNode instanceof HTMLElement) ||
        (placement === 'input' && !findReactComponent(isNativeEmoteButton, fiber))
      )
        return null;
      const wrapper = fiber.stateNode;
      if (placement === 'input')
        return { key: window.location.pathname, data: { wrapper, target: wrapper, settings: null } };
      const footer = findFiberParent<{ id?: string }>(
        fiber,
        (parent) => parent.memoizedProps?.id === 'chatroom-footer',
        80,
      );
      if (!footer) return null;
      const icon = findReactComponent<Record<string, unknown>>(
        (child) => child.type === 'svg' && child.memoizedProps?.['data-ds-icon'] === 'Settings',
        footer,
      );
      const settings = icon && findFiberParent(icon, (parent) => parent.type === 'button', 40);
      const button = settings && getReactHost(settings);
      const target = button?.parentElement;
      if (!button || !target) return null;
      return { key: `${window.location.pathname}:${id(target)}`, data: { wrapper, target, settings: button } };
    },
    hook: (fiber, { wrapper, target, settings }) => {
      const order = settings?.style.getPropertyValue('order') ?? '';
      const priority = settings?.style.getPropertyPriority('order') ?? '';
      // Keep these controls ahead of the native send button without competing portal anchors.
      settings?.style.setProperty('order', '-2');
      const component = mountComponent(target, <EmoteButton wrapper={wrapper} order={settings ? -1 : undefined} />);
      const restoreNative = placement === 'input' ? replaceNativeEmoteButton(fiber) : null;
      return (): void => {
        component.unmount();
        restoreNative?.();
        if (settings?.style.getPropertyValue('order') === '-2') {
          if (order) settings.style.setProperty('order', order, priority);
          else settings.style.removeProperty('order');
        }
      };
    },
  });
}
