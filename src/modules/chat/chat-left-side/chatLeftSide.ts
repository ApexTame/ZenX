import { getKickRoute } from '~/common/kickRoute';
import { watchReactComponents } from '~/composables/UseReactHook';
import { createObjectId } from '~/composables/usePlayerHost';

const layoutAttribute = 'data-zenx-chat-left';

export function syncChatLeftRoute(pageDocument: Document): boolean {
  const { pathname, search, hostname } = pageDocument.location;
  const { kind } = getKickRoute(pathname, search, hostname);
  const active = kind === 'channel' || kind === 'vod';
  pageDocument.documentElement.toggleAttribute(layoutAttribute, active);
  return active;
}

function observeChatWidth(row: HTMLElement, chat: HTMLElement): () => void {
  const property = '--zenx-chat-left-width';
  const previousWidth = row.style.getPropertyValue(property);
  const previousPriority = row.style.getPropertyPriority(property);
  let appliedWidth: number | undefined;
  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const width = entry.borderBoxSize[0]?.inlineSize ?? entry.contentRect.width;
    if (width === appliedWidth) return;
    appliedWidth = width;
    row.style.setProperty(property, `${width}px`);
  });
  observer.observe(chat, { box: 'border-box' });
  return (): void => {
    observer.disconnect();
    if (appliedWidth === undefined || row.style.getPropertyValue(property) !== `${appliedWidth}px`) return;
    if (previousWidth) row.style.setProperty(property, previousWidth, previousPriority);
    else row.style.removeProperty(property);
  };
}

export function setChatOnLeft(pageDocument: Document, enabled: boolean): (() => void) | void {
  if (!enabled) {
    // The saved setting may have changed since the loading layout was applied.
    pageDocument.documentElement.removeAttribute(layoutAttribute);
    return;
  }

  const navigation = pageDocument.defaultView?.navigation;
  const syncRoute = (): boolean => syncChatLeftRoute(pageDocument);
  syncRoute();
  navigation?.addEventListener('currententrychange', syncRoute);

  // Kick can keep the previous channel mounted during navigation. Each player needs its own chat width.
  const layouts = new WeakMap<HTMLElement, () => void>();
  const rowId = createObjectId();
  const stopLayout = watchReactComponents<Record<string, unknown>, { row: HTMLElement; chat: HTMLElement }>({
    document: pageDocument,
    filter: 'host',
    hostId: 'channel-chatroom',
    // Older Firefox versions have no Navigation API. Refresh the route on the shared React scan there.
    enabled: navigation ? () => pageDocument.documentElement.hasAttribute(layoutAttribute) : syncRoute,
    identify: ({ stateNode: chat }) => {
      if (!(chat instanceof HTMLElement) || !chat.isConnected) return null;
      const row = chat.closest<HTMLElement>('.under-header');
      return row ? { key: String(rowId(row)), data: { row, chat } } : null;
    },
    hook: (_fiber, { row, chat }) => {
      layouts.get(row)?.();
      const cleanup = observeChatWidth(row, chat);
      layouts.set(row, cleanup);
      return (): void => {
        if (layouts.get(row) !== cleanup) return;
        layouts.delete(row);
        cleanup();
      };
    },
  });
  return (): void => {
    navigation?.removeEventListener('currententrychange', syncRoute);
    stopLayout();
    pageDocument.documentElement.removeAttribute(layoutAttribute);
  };
}
