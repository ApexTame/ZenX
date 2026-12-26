import { SiteApp } from '~/app/site/SiteApp';
import { watchReactComponents } from '~/composables/UseReactHook';
import { interceptKickAuthorization } from '~/lib/Kick/request';
import { mountComponent } from '~/modules/mountComponent';
import { interceptVodPlayback } from '~/store/vodPlayback';

const ZenxClickUi =
  '#zenx-root, .zenx-options-button, [data-zenx-settings-popover], .zenx-options-warning, .zenx-search, .zenx-emote-menu, .zenx-user-card, .zenx-picker';

// Keep document/window third-party click trackers off ZenX UI while leaving document.body portals to React.
function isolateZenxClicks(): () => void {
  const { addEventListener: nativeAdd, removeEventListener: nativeRemove } = EventTarget.prototype;
  const guards = new Set<{
    target: EventTarget;
    listener: EventListenerOrEventListenerObject;
    options: AddEventListenerOptions;
    remove: () => void;
  }>();
  const findGuard = (target: EventTarget, listener: EventListenerOrEventListenerObject, capture: boolean) => {
    for (const guard of guards) {
      if (guard.target === target && guard.listener === listener && guard.options.capture === capture) return guard;
    }
  };
  const isPageRoot = (target: EventTarget): boolean =>
    target === window || target === document || target === document.documentElement;

  EventTarget.prototype.addEventListener = function addEventListener(type, listener, options): void {
    if (type !== 'click' || !listener || !isPageRoot(this)) {
      nativeAdd.call(this, type, listener, options);
      return;
    }
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const { once, passive, signal } = typeof options === 'object' && options ? options : {};
    if (signal?.aborted || findGuard(this, listener, capture)) return;

    const wrapped: EventListener = (event) => {
      if (event.target instanceof Element && event.target.closest(ZenxClickUi)) return;
      if (once) remove();
      if (typeof listener === 'function') listener.call(this, event);
      else listener.handleEvent(event);
    };
    const remove = (): void => {
      guards.delete(guard);
      signal?.removeEventListener('abort', remove);
      nativeRemove.call(this, type, wrapped, { capture });
    };
    const guard = { target: this, listener, options: { capture, once, passive, signal }, remove };
    // A previous hot reload may have handed this exact listener back to the browser.
    nativeRemove.call(this, type, listener, { capture });
    nativeAdd.call(this, type, wrapped, { capture, passive, signal });
    guards.add(guard);
    signal?.addEventListener('abort', remove, { once: true });
  };

  EventTarget.prototype.removeEventListener = function removeEventListener(type, listener, options): void {
    if (type === 'click' && listener) {
      const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
      findGuard(this, listener, capture)?.remove();
    }
    nativeRemove.call(this, type, listener, options);
  };

  return (): void => {
    for (const { target, listener, options, remove } of guards) {
      remove();
      nativeAdd.call(target, 'click', listener, options);
    }
    EventTarget.prototype.addEventListener = nativeAdd;
    EventTarget.prototype.removeEventListener = nativeRemove;
  };
}

export function mountSite(): () => void {
  const stopClickIsolation = isolateZenxClicks();
  interceptVodPlayback();
  const stopAuthInterceptor = interceptKickAuthorization();

  const stopSite = watchReactComponents({
    filter: 'root',
    identify: (fiber) =>
      fiber.tag === 3 &&
      fiber.child &&
      fiber.memoizedState &&
      Reflect.get(fiber.memoizedState, 'isDehydrated') === false
        ? { key: 'hydrated', data: undefined }
        : null,
    hook: () => {
      const app = mountComponent(null, <SiteApp />);
      return app.unmount;
    },
  });

  return (): void => {
    stopSite();
    stopAuthInterceptor();
    stopClickIsolation();
  };
}
