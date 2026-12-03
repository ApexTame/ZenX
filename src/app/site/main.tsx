import { StrictMode } from 'react';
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
  const guards = new WeakMap<EventListenerOrEventListenerObject, EventListener>();
  const isPageRoot = (target: EventTarget): boolean =>
    target === window || target === document || target === document.documentElement;

  EventTarget.prototype.addEventListener = function addEventListener(type, listener, options): void {
    if (type !== 'click' || !listener || !isPageRoot(this)) {
      nativeAdd.call(this, type, listener, options);
      return;
    }
    const once = typeof options === 'object' && options !== null && Boolean(options.once);
    const nativeOptions = once ? { ...options, once: false } : options;
    let guard = once ? undefined : guards.get(listener);
    if (!guard) {
      const wrapped: EventListener = function (this: EventTarget, event: Event): void {
        if (event.target instanceof Element && event.target.closest(ZenxClickUi)) return;
        if (once) nativeRemove.call(this, type, wrapped, nativeOptions);
        if (typeof listener === 'function') listener.call(this, event);
        else listener.handleEvent(event);
      };
      guard = wrapped;
      if (!once) guards.set(listener, guard);
    }
    nativeAdd.call(this, type, guard, nativeOptions);
  };

  EventTarget.prototype.removeEventListener = function removeEventListener(type, listener, options): void {
    const guard = type === 'click' && listener && isPageRoot(this) ? guards.get(listener) : undefined;
    nativeRemove.call(this, type, guard ?? listener, options);
  };

  return (): void => {
    EventTarget.prototype.addEventListener = nativeAdd;
    EventTarget.prototype.removeEventListener = nativeRemove;
  };
}

export function mountSite(): () => void {
  const stopClickIsolation = isolateZenxClicks();
  interceptVodPlayback();
  const stopAuthInterceptor = interceptKickAuthorization();

  const stopSite = watchReactComponents({
    identify: (fiber) =>
      fiber.tag === 3 &&
      fiber.child &&
      fiber.memoizedState &&
      Reflect.get(fiber.memoizedState, 'isDehydrated') === false
        ? { key: 'hydrated', data: undefined }
        : null,
    hook: () => {
      const app = mountComponent(
        null,
        <StrictMode>
          <SiteApp />
        </StrictMode>,
      );
      return app.unmount;
    },
  });

  return (): void => {
    stopSite();
    stopAuthInterceptor();
    stopClickIsolation();
  };
}
