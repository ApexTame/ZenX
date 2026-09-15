import type { ChatModule } from '~/modules/moduleDefinition';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '~/assets/Scss/chat/chat.scss';
import { ChatApp } from '~/app/chat/ChatApp';
import { hookKickChat } from '~/common/chat/kickChatHook';
import { log } from '~/lib/logger';
import { getKickRoute, getKickRouteKey } from '~/common/kickRoute';
import { publishNativeChatMessages } from '~/lib/Kick/realtime';
import { applyRootAppearance } from '~/store/rootAppearance';

export function mountChat(chatModules: ChatModule[]): () => void {
  let mountedContainer: HTMLElement | null = null;
  let mountedRoute = '';
  let chatHost: HTMLElement | null = null;
  let chatRoot: ReturnType<typeof createRoot> | null = null;

  const clearMount = (): void => {
    chatRoot?.unmount();
    chatRoot = null;
    chatHost?.remove();
    chatHost = null;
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
    if (!chatRoot) {
      chatHost = document.createElement('div');
      chatHost.className = 'zenx-chat-root';
      chatRoot = createRoot(chatHost);
    }
    if (container !== mountedContainer && chatHost) {
      container.append(chatHost);
      mountedContainer = container;
    }
    if (!chatRoot || routeKey === mountedRoute) return;

    applyRootAppearance();
    mountedRoute = routeKey;
    chatRoot.render(
      <StrictMode>
        <ChatApp route={route} chatModules={chatModules} chatActions={chatHook.actions} />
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
      if (mountedContainer !== previousContainer || previousContainer?.isConnected !== false) return;
      const route = getKickRoute(location.pathname, location.search, location.hostname);
      // Kick replaces the native VOD surface on seek; keep our root and replay cache alive.
      if (route.kind !== 'vod' || getKickRouteKey(route) !== mountedRoute) clearMount();
    });
  };

  const chatHook = hookKickChat({
    onMessages: publishNativeChatMessages,
    onSurface: handleSurface,
  });
  const originalPushState = history.pushState;
  const originalReplaceState = history.replaceState;
  const handleNavigation = (): void => {
    if (mountedContainer?.isConnected) renderChat(mountedContainer);
    else if (getKickRouteKey(getKickRoute(location.pathname, location.search, location.hostname)) !== mountedRoute)
      clearMount();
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
    chatHook.stop();
    clearMount();
  };
}
