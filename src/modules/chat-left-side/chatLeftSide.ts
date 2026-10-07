import { getKickRoute } from '~/common/kickRoute';
import {
  findFiberParent,
  findReactComponent,
  getReactHost,
  getReactRoot,
  watchReactComponents,
  watchReactHost,
} from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';

function getLayoutBranch(layout: HTMLElement, element: HTMLElement): HTMLElement | null {
  let branch = [...layout.children].find((child) => child.contains(element));
  // A display: contents wrapper does not participate in the flex layout.
  while (branch instanceof HTMLElement && getComputedStyle(branch).display === 'contents') {
    branch = [...branch.children].find((child) => child.contains(element));
  }
  return branch instanceof HTMLElement ? branch : null;
}

function getLayoutBranches(fiber: ReactFiber, first: HTMLElement, second: HTMLElement): HTMLElement[] {
  const layout = findFiberParent(
    fiber,
    (parent) =>
      typeof parent.type === 'string' &&
      parent.stateNode instanceof HTMLElement &&
      parent.stateNode.contains(first) &&
      parent.stateNode.contains(second),
    100,
  )?.stateNode;
  if (!(layout instanceof HTMLElement)) return [];
  const firstBranch = getLayoutBranch(layout, first);
  const secondBranch = getLayoutBranch(layout, second);
  return firstBranch && secondBranch && firstBranch !== secondBranch ? [firstBranch, secondBranch] : [];
}

function markHost(element: HTMLElement, role: string): () => void {
  const attribute = 'data-zenx-chat-left';
  const previous = element.getAttribute(attribute);
  element.setAttribute(attribute, role);
  return (): void => {
    if (element.getAttribute(attribute) !== role) return;
    if (previous === null) element.removeAttribute(attribute);
    else element.setAttribute(attribute, previous);
  };
}

export function moveChatToLeft(pageDocument: Document): () => void {
  const style = pageDocument.createElement('style');
  style.textContent = `
    @media (min-width: 1024px) {
      [data-zenx-chat-left='sidebar'] { order: 2 !important; }
      [data-zenx-chat-left='content'] { order: 1 !important; }
      [data-theatre='false'] [data-zenx-chat-left='stream'] { order: 2 !important; }
      [data-theatre='false'] [data-zenx-chat-left='chat'] { order: 1 !important; }
      [data-theatre='true'] [data-zenx-chat-left='content'] {
        flex-direction: row-reverse !important;
        min-width: 0;
      }
      [data-theatre='true'] [data-zenx-chat-left='content'] [data-zenx-chat-left='controls'] {
        left: var(--zenx-chat-left-width, var(--chat-width)) !important;
        right: 0 !important;
        width: auto !important;
      }
    }
  `;
  (pageDocument.head ?? pageDocument.documentElement).append(style);
  const ids = new WeakMap<HTMLElement, number>();
  let nextId = 0;
  const id = (element: HTMLElement): number => {
    const value = ids.get(element) ?? nextId++;
    ids.set(element, value);
    return value;
  };
  const stopLayout = watchReactComponents<Record<string, unknown>, { hosts: HTMLElement[]; chat: HTMLElement }>({
    document: pageDocument,
    identify: (fiber) => {
      if (
        typeof fiber.type !== 'string' ||
        fiber.memoizedProps?.['data-theatre'] === undefined ||
        !(fiber.stateNode instanceof HTMLElement)
      )
        return null;
      const route = getKickRoute(
        pageDocument.location.pathname,
        pageDocument.location.search,
        pageDocument.location.hostname,
      );
      if (route.kind !== 'channel' && route.kind !== 'vod') return null;
      const main = findReactComponent((child) => child.type === 'main', fiber);
      const sidebar = findReactComponent<{ id?: string }>(
        (child) => typeof child.type === 'string' && child.memoizedProps?.id === 'sidebar-wrapper',
        fiber,
      );
      // Kick's chat can have a reverse-portal owner outside the page layout's fiber subtree.
      const chat = findReactComponent<{ id?: string }>(
        (child) =>
          child.type === 'div' &&
          child.memoizedProps?.id === 'channel-chatroom' &&
          child.stateNode instanceof HTMLElement &&
          fiber.stateNode instanceof HTMLElement &&
          fiber.stateNode.contains(child.stateNode),
        getReactRoot(pageDocument),
      );
      const mainHost = main && getReactHost(main);
      const sidebarHost = sidebar && getReactHost(sidebar);
      const chatHost = chat && getReactHost(chat);
      if (!main || !sidebar || !mainHost || !sidebarHost || !chatHost) return null;
      const inner = getLayoutBranches(main, mainHost, chatHost);
      const outer = getLayoutBranches(sidebar, sidebarHost, chatHost);
      if (inner.length !== 2 || outer.length !== 2) return null;
      const hosts = [...inner, ...outer];
      return {
        key: `${pageDocument.location.pathname}:${String(fiber.memoizedProps['data-theatre'])}:${hosts.map(id).join(':')}`,
        data: { hosts, chat: chatHost },
      };
    },
    hook: (_fiber, { hosts, chat }) => {
      const roles = ['stream', 'chat', 'sidebar', 'content'];
      const cleanups = hosts.map((host, index) => markHost(host, roles[index]));
      const content = hosts[3];
      const property = '--zenx-chat-left-width';
      const previousWidth = content.style.getPropertyValue(property);
      const previousPriority = content.style.getPropertyPriority(property);
      let appliedWidth = '';
      const updateWidth = (width: number): void => {
        const value = `${width}px`;
        if (value === appliedWidth) return;
        appliedWidth = value;
        content.style.setProperty(property, value);
      };
      updateWidth(chat.getBoundingClientRect().width);
      const observer = new ResizeObserver(([entry]) => {
        if (entry) updateWidth(entry.borderBoxSize[0]?.inlineSize ?? entry.contentRect.width);
      });
      observer.observe(chat);
      return (): void => {
        observer.disconnect();
        cleanups.forEach((cleanup) => cleanup());
        if (content.style.getPropertyValue(property) !== appliedWidth) return;
        if (previousWidth) content.style.setProperty(property, previousWidth, previousPriority);
        else content.style.removeProperty(property);
      };
    },
  });
  const stopControls = watchReactHost(
    (props) => {
      if (props['aria-label'] !== 'Loaded progress') return false;
      const route = getKickRoute(
        pageDocument.location.pathname,
        pageDocument.location.search,
        pageDocument.location.hostname,
      );
      return route.kind === 'channel' || route.kind === 'vod';
    },
    (_progress, fiber) => {
      const controls = findFiberParent(
        fiber,
        (parent) => (parent.type as { displayName?: string } | null)?.displayName === 'MainPlayerControls.Root',
        40,
      );
      const host = controls && getReactHost(controls);
      return host ? markHost(host, 'controls') : (): void => undefined;
    },
    pageDocument,
  );
  return (): void => {
    stopControls();
    stopLayout();
    style.remove();
  };
}
