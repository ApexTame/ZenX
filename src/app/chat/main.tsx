import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '~/assets/Scss/chat/chat.scss';
import { getKickRoute, getKickRouteKey } from '~/common/playback';
import { ChatApp } from '~/app/chat/ChatApp';
import { log } from '~/common/logger';
import { applyRootAppearance } from '~/store/rootAppearance';

function findMessageHost(pageDocument: Document): HTMLElement | null {
  const hosts = Array.from(pageDocument.querySelectorAll<HTMLElement>('#chatroom-messages'));
  return hosts.find((host) => host.getClientRects().length > 0) ?? hosts[0] ?? null;
}

function removeNativeChat(host: HTMLElement): void {
  host.querySelectorAll(':scope > .no-scrollbar.relative').forEach((element) => element.remove());
}

export function mountChat(): () => void {
  let mountedHost: HTMLElement | null = null;
  let mountedContainer: HTMLElement | null = null;
  let mountedRoute = '';
  let chatRoot: ReturnType<typeof createRoot> | null = null;

  const clearMount = (): void => {
    chatRoot?.unmount();
    chatRoot = null;
    mountedContainer?.remove();
    mountedContainer = null;
    mountedHost = null;
    mountedRoute = '';
  };

  const mount = (): void => {
    const host = findMessageHost(document);
    const route = getKickRoute(window.location.pathname, window.location.search, window.location.hostname);
    const routeKey = getKickRouteKey(route);
    const existingContainer = host?.querySelector<HTMLElement>(':scope > zenx-container') ?? null;

    if (!host || route.kind === 'unknown') {
      if (mountedHost) clearMount();
      return;
    }

    applyRootAppearance();
    removeNativeChat(host);
    if (routeKey === mountedRoute && chatRoot && mountedContainer) {
      if (mountedContainer.parentElement !== host) host.append(mountedContainer);
      mountedHost = host;
      return;
    }
    if (host === mountedHost && routeKey === mountedRoute && existingContainer) return;

    clearMount();
    const container = document.createElement('zenx-container');
    host.append(container);

    mountedHost = host;
    mountedContainer = container;
    mountedRoute = routeKey;
    chatRoot = createRoot(container);
    chatRoot.render(
      <StrictMode>
        <ChatApp route={route} />
      </StrictMode>,
    );
    log.info(`Custom chat mounted (${route.kind}) (site/kick)`);
  };

  mount();
  const observer = new MutationObserver(mount);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  const originalPushState = history.pushState;
  const originalReplaceState = history.replaceState;
  const handleNavigation = (): void => queueMicrotask(mount);
  const pushState: History['pushState'] = function (...args): void {
    originalPushState.apply(history, args);
    handleNavigation();
  };
  const replaceState: History['replaceState'] = function (...args): void {
    originalReplaceState.apply(history, args);
    handleNavigation();
  };
  history.pushState = pushState;
  history.replaceState = replaceState;
  window.addEventListener('popstate', handleNavigation);

  return (): void => {
    observer.disconnect();
    window.removeEventListener('popstate', handleNavigation);
    if (history.pushState === pushState) history.pushState = originalPushState;
    if (history.replaceState === replaceState) history.replaceState = originalReplaceState;
    clearMount();
  };
}
