import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '~/assets/Scss/chat/chat.scss';
import { ChatApp } from '~/app/chat/ChatApp';
import { hookKickChat } from '~/app/chat/kickChatHook';
import { log } from '~/common/logger';
import { getKickRoute, getKickRouteKey } from '~/common/playback';
import { publishNativeChatMessages } from '~/lib/realtime';
import { applyRootAppearance } from '~/store/rootAppearance';

export function mountChat(): () => void {
  let mountedContainer: HTMLElement | null = null;
  let mountedRoute = '';
  let chatRoot: ReturnType<typeof createRoot> | null = null;

  const clearMount = (): void => {
    chatRoot?.unmount();
    chatRoot = null;
    mountedContainer = null;
    mountedRoute = '';
  };

  const renderChat = (container: HTMLElement): void => {
    const route = getKickRoute(window.location.pathname, window.location.search, window.location.hostname);
    if (route.kind === 'unknown') {
      clearMount();
      return;
    }

    const routeKey = getKickRouteKey(route);
    if (container !== mountedContainer) {
      clearMount();
      mountedContainer = container;
      chatRoot = createRoot(container);
    }
    if (!chatRoot || routeKey === mountedRoute) return;

    applyRootAppearance();
    mountedRoute = routeKey;
    chatRoot.render(
      <StrictMode>
        <ChatApp route={route} />
      </StrictMode>,
    );
    log.info(`Custom chat mounted (${route.kind}) (site/kick)`);
  };

  const handleSurface = (container: HTMLElement | null): void => {
    if (container) {
      queueMicrotask((): void => {
        if (container.isConnected) renderChat(container);
      });
      return;
    }

    const previousContainer = mountedContainer;
    queueMicrotask((): void => {
      if (mountedContainer === previousContainer && previousContainer?.isConnected === false) clearMount();
    });
  };

  const stopChatHook = hookKickChat({
    onMessages: publishNativeChatMessages,
    onSurface: handleSurface,
  });
  const originalPushState = history.pushState;
  const originalReplaceState = history.replaceState;
  const handleNavigation = (): void => {
    if (mountedContainer?.isConnected) renderChat(mountedContainer);
  };
  const pushState: History['pushState'] = function (...args): void {
    originalPushState.apply(history, args);
    queueMicrotask(handleNavigation);
  };
  const replaceState: History['replaceState'] = function (...args): void {
    originalReplaceState.apply(history, args);
    queueMicrotask(handleNavigation);
  };
  history.pushState = pushState;
  history.replaceState = replaceState;
  window.addEventListener('popstate', handleNavigation);

  return (): void => {
    window.removeEventListener('popstate', handleNavigation);
    if (history.pushState === pushState) history.pushState = originalPushState;
    if (history.replaceState === replaceState) history.replaceState = originalReplaceState;
    stopChatHook();
    clearMount();
  };
}
