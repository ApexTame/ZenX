import { watchReactHost } from '~/composables/UseReactHook';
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
  let players = 0;
  let stopPlayers: (() => void) | null = null;

  const restore = (): void => {
    if (chatHost.parentElement === overlay) nativeSurface.append(chatHost);
    overlay.remove();
  };

  const isChannelOrVod = (): boolean => {
    const route = getKickRoute(location.pathname, location.search, location.hostname);
    return route.kind === 'channel' || route.kind === 'vod';
  };
  const synchronize = (): void => {
    const fullscreen = document.fullscreenElement;
    if (!players || !isChannelOrVod() || !nativeSurface.isConnected || !(fullscreen instanceof HTMLElement)) {
      restore();
      return;
    }
    // Only move ZenX's own portal host. Kick retains its surface and refs, while
    // the mounted chat keeps its history, subscriptions, and scroll state.
    if (overlay.parentElement !== fullscreen) fullscreen.append(overlay);
    if (chatHost.parentElement !== overlay) overlay.append(chatHost);
  };

  const watchFullscreen = (): void => {
    stopPlayers?.();
    stopPlayers = null;
    const fullscreen = document.fullscreenElement;
    if (!enabled || !(fullscreen instanceof HTMLElement)) return;
    const stopWatching = watchReactHost(
      (props, fiber) =>
        props.id === 'video-player' && fiber.stateNode instanceof Node && fullscreen.contains(fiber.stateNode),
      () => {
        players += 1;
        synchronize();
        return (): void => {
          players -= 1;
          if (!players) restore();
        };
      },
      // Older Firefox versions rely on the shared React scan for same-container navigation.
      { id: 'video-player', enabled: window.navigation ? undefined : isChannelOrVod },
    );
    window.navigation?.addEventListener('currententrychange', synchronize);
    stopPlayers = (): void => {
      window.navigation?.removeEventListener('currententrychange', synchronize);
      stopWatching();
    };
  };

  const updateEnabled = (value: unknown): void => {
    enabled = value === true;
    if (enabled) (document.head ?? document.documentElement).append(style);
    else style.remove();
    watchFullscreen();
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
  document.addEventListener('fullscreenchange', watchFullscreen);

  return (): void => {
    document.removeEventListener('fullscreenchange', watchFullscreen);
    stopPlayers?.();
    unsubscribe.forEach((stop) => stop());
    restore();
    style.remove();
  };
}
