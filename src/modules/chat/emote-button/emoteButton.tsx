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
import { asRecord } from '~/common/objects';
import { watchClosedNativeEmotePicker } from '~/common/chat/pruneNativeEmotePicker';
import { EmoteButton } from '~/modules/chat/emote-button/components/EmoteMenuButton';

export type EmoteButtonPlacement = 'input' | 'below';

function isNativeEmoteButton(fiber: ReactFiber<Record<string, unknown>>): boolean {
  const icon = fiber.memoizedProps?.Icon as { displayName?: string } | undefined;
  return typeof fiber.type === 'function' && icon?.displayName === 'SmileIcon';
}

type ButtonStateDispatch = (value: unknown) => void;

// Kick adds store/selector hooks ahead of its button ref useState; walk the hook list rather than assuming hook #0.
function findNativeButtonDispatch(fiber: ReactFiber, button: HTMLButtonElement): ButtonStateDispatch | null {
  let fallback: ButtonStateDispatch | null = null;
  for (let hook = fiber.memoizedState; hook; hook = hook.next) {
    const dispatch = asRecord(Reflect.get(hook, 'queue'))?.dispatch;
    if (typeof dispatch !== 'function') continue;
    if (hook.memoizedState === button || hook.memoizedState === null) return dispatch as ButtonStateDispatch;
    fallback ??= dispatch as ButtonStateDispatch;
  }
  return fallback;
}

interface NativeEmoteButton {
  fiber: ReactFiber;
  button: HTMLButtonElement;
  dispatch: ButtonStateDispatch;
  renderer: unknown;
  revision: number;
}

export function mountEmoteButton(placement: EmoteButtonPlacement): () => void {
  const ids = new WeakMap<Node, number>();
  const nativeButtons = new WeakMap<ReactFiber, NativeEmoteButton>();
  let nextId = 0;
  const id = (node: Node | null): number => {
    if (!node) return -1;
    const value = ids.get(node) ?? nextId++;
    ids.set(node, value);
    return value;
  };
  const stopPrunePicker = watchClosedNativeEmotePicker();
  const stopButton = watchReactComponents<
    Record<string, unknown>,
    { wrapper: HTMLElement; target: HTMLElement; settings: HTMLElement | null; native: NativeEmoteButton | null }
  >({
    filter: 'host',
    hostId: 'chat-input-wrapper',
    enabled: () =>
      getKickRoute(window.location.pathname, window.location.search, window.location.hostname).kind !== 'unknown',
    identify: (fiber) => {
      if (
        fiber.type !== 'div' ||
        fiber.memoizedProps?.id !== 'chat-input-wrapper' ||
        getKickRoute(window.location.pathname, window.location.search, window.location.hostname).kind === 'unknown' ||
        !(fiber.stateNode instanceof HTMLElement)
      )
        return null;
      const wrapper = fiber.stateNode;
      if (placement === 'input') {
        const nativeFiber = findReactComponent(isNativeEmoteButton, fiber);
        if (!nativeFiber) return null;
        let native =
          nativeButtons.get(nativeFiber) ?? (nativeFiber.alternate && nativeButtons.get(nativeFiber.alternate));
        if (!native) {
          const button = getReactHost(nativeFiber);
          const dispatch = button instanceof HTMLButtonElement ? findNativeButtonDispatch(nativeFiber, button) : null;
          if (!(button instanceof HTMLButtonElement) || !dispatch) return null;
          native = { fiber: nativeFiber, button, dispatch, renderer: nativeFiber.type, revision: 0 };
        } else if (native.renderer !== nativeFiber.type) {
          // Kick can reset the renderer without replacing the input wrapper.
          native.revision += 1;
          native.renderer = nativeFiber.type;
        }
        native.fiber = nativeFiber;
        nativeButtons.set(nativeFiber, native);
        return {
          key: `${window.location.pathname}:${id(native.button)}:${native.revision}`,
          data: { wrapper, target: wrapper, settings: null, native },
        };
      }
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
      return {
        key: `${window.location.pathname}:${id(target)}`,
        data: { wrapper, target, settings: button, native: null },
      };
    },
    hook: (_fiber, { wrapper, target, settings, native }) => {
      const order = settings?.style.getPropertyValue('order') ?? '';
      const priority = settings?.style.getPropertyPriority('order') ?? '';
      // Keep these controls ahead of the native send button without competing portal anchors.
      settings?.style.setProperty('order', '-2');
      const component = mountComponent(target, <EmoteButton wrapper={wrapper} order={settings ? -1 : undefined} />);
      const restoreNative = native
        ? patchReactRenderer(
            native.fiber,
            (original) =>
              function (props) {
                original.call(this, props);
                return null;
              },
          )
        : null;
      if (native) {
        native.renderer = native.fiber.type;
        native.dispatch((current: HTMLButtonElement | null) => (current === null ? native.button : null));
      }
      return (): void => {
        component.unmount();
        restoreNative?.();
        if (native && wrapper.isConnected) native.dispatch(native.button);
        if (settings?.style.getPropertyValue('order') === '-2') {
          if (order) settings.style.setProperty('order', order, priority);
          else settings.style.removeProperty('order');
        }
      };
    },
  });
  return (): void => {
    stopButton();
    stopPrunePicker();
  };
}
