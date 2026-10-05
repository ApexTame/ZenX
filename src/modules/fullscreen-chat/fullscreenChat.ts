import { findReactHost } from '~/composables/UseReactHook';
import { getKickRoute } from '~/common/kickRoute';
import { readModuleSetting, subscribeModuleSetting, subscribeModuleSettingPreview } from '~/db/moduleSettings';
import fullscreenChatStyles from '~/assets/Scss/modules/fullscreen-chat.scss?inline';

const positions = new Set(['left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right']);

function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function mountFullscreenChat(nativeSurface: HTMLElement, chatHost: HTMLElement): () => void {
  const overlay = document.createElement('zenx-container');
  overlay.setAttribute('data-zenx-fullscreen-chat', '');
  overlay.setAttribute('role', 'region');
  overlay.setAttribute('aria-label', 'Fullscreen chat');
  const style = document.createElement('style');
  style.textContent = fullscreenChatStyles;
  let enabled = false;

  const restore = (): void => {
    if (chatHost.parentElement === overlay) nativeSurface.append(chatHost);
    overlay.remove();
  };

  const synchronize = (): void => {
    const fullscreen = document.fullscreenElement;
    const route = getKickRoute(location.pathname, location.search, location.hostname);
    const video =
      enabled &&
      (route.kind === 'channel' || route.kind === 'vod') &&
      fullscreen &&
      findReactHost(
        (props, fiber) =>
          props.id === 'video-player' && fiber.stateNode instanceof Node && fullscreen.contains(fiber.stateNode),
      );
    if (!video || !nativeSurface.isConnected || !(fullscreen instanceof HTMLElement)) {
      restore();
      return;
    }
    // Only move ZenX's own portal host. Kick retains its surface and refs, while
    // the mounted chat keeps its history, subscriptions, and scroll state.
    if (overlay.parentElement !== fullscreen) fullscreen.append(overlay);
    if (chatHost.parentElement !== overlay) overlay.append(chatHost);
  };

  const updateEnabled = (value: unknown): void => {
    enabled = value === true;
    if (enabled) (document.head ?? document.documentElement).append(style);
    else style.remove();
    synchronize();
  };
  const updateWidth = (value: unknown): void => {
    overlay.style.setProperty('--zenx-fullscreen-chat-width', `${boundedNumber(value, 340, 240, 600)}px`);
  };
  const updateTransparency = (value: unknown): void => {
    overlay.style.setProperty('--zenx-fullscreen-chat-opacity', `${100 - boundedNumber(value, 30, 0, 100)}%`);
  };
  const updatePosition = (value: unknown): void => {
    overlay.dataset.zenxFullscreenPosition = typeof value === 'string' && positions.has(value) ? value : 'right';
  };
  const settings = [
    ['fullscreen-chat-width', updateWidth],
    ['fullscreen-chat-transparency', updateTransparency],
    ['fullscreen-chat-position', updatePosition],
    ['fullscreen-chat', updateEnabled],
  ] as const;
  const unsubscribe = settings.flatMap(([id, update]) => {
    update(readModuleSetting(id));
    return [subscribeModuleSetting(id, update), subscribeModuleSettingPreview(id, update)];
  });
  document.addEventListener('fullscreenchange', synchronize);

  return (): void => {
    document.removeEventListener('fullscreenchange', synchronize);
    unsubscribe.forEach((stop) => stop());
    restore();
    style.remove();
  };
}
