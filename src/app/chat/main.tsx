import type { ChatModule } from '~/modules/moduleDefinition';
import { StrictMode } from 'react';
import { mountComponent } from '~/modules/mountComponent';
import '~/assets/Scss/chat/chat.scss';
import { ChatApp } from '~/app/chat/ChatApp';
import { hookKickChat } from '~/common/chat/kickChatHook';
import { log } from '~/lib/logger';
import { getKickRoute, getKickRouteKey } from '~/common/kickRoute';
import { publishNativeChatMessages } from '~/lib/Kick/realtime';
import { interceptChatSender } from '~/lib/Kick/chatSender';
import { applyRootAppearance } from '~/store/rootAppearance';
import { mountFullscreenChat } from '~/modules/fullscreen-chat/fullscreenChat';

export function mountChat(chatModules: ChatModule[]): () => void {
  const stopSender = interceptChatSender();
  let mountedContainer: HTMLElement | null = null;
  let mountedRoute = '';
  let renderedContainer: HTMLElement | null = null;
  let chatHost: HTMLElement | null = null;
  let chatRoot: ReturnType<typeof mountComponent> | null = null;
  let stopFullscreenChat: (() => void) | null = null;

  const clearMount = (): void => {
    stopFullscreenChat?.();
    stopFullscreenChat = null;
    chatRoot?.unmount();
    chatRoot = null;
    chatHost?.remove();
    chatHost = null;
    mountedContainer = null;
    mountedRoute = '';
    renderedContainer = null;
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
      chatHost.className = 'zenx-chat-surface';
      chatRoot = mountComponent(chatHost);
    }
    if (container !== mountedContainer && chatHost) {
      stopFullscreenChat?.();
      container.append(chatHost);
      mountedContainer = container;
      stopFullscreenChat = mountFullscreenChat(container, chatHost);
    }
    if (!chatRoot || (routeKey === mountedRoute && container === renderedContainer)) return;

    applyRootAppearance();
    mountedRoute = routeKey;
    renderedContainer = container;
    chatRoot.render(
      <StrictMode>
        <ChatApp
          key={routeKey}
          route={route}
          chatModules={chatModules}
          chatActions={chatHook.actions}
          host={container}
        />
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
      clearMount();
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
    stopSender();
    window.removeEventListener('popstate', handleNavigation);
    if (history.pushState === pushState) history.pushState = originalPushState;
    if (history.replaceState === replaceState) history.replaceState = originalReplaceState;
    chatHook.stop();
    clearMount();
  };
}
