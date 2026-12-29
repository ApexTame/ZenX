import { findReactComponent, findFiberParent, getReactFiber, watchReactComponents } from '~/composables/UseReactHook';
import { getKickRoute } from '~/common/kickRoute';
import type { KickEditorElement } from '~/types/editor';
import type { KickRoute } from '~/types/playback';
import type { ReactFiber } from '~/composables/UseReactHook';

export function claimChatKey(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

export function isChannelOrVod(pageDocument: Document = document): boolean {
  const { pathname, search, hostname } = pageDocument.location;
  const { kind } = getKickRoute(pathname, search, hostname);
  return kind === 'channel' || kind === 'vod';
}

export function getChatHostFiber(host: HTMLElement) {
  return findFiberParent<Record<string, unknown>>(
    getReactFiber(host),
    (fiber) => fiber.memoizedProps?.id === 'chatroom' || fiber.memoizedProps?.id === 'channel-chatroom',
    80,
  );
}

export function getChatHostInput(host: HTMLElement): KickEditorElement | null {
  const root = getChatHostFiber(host);
  if (!root) return null;
  const input = findReactComponent<Record<string, unknown>>(
    (fiber) => fiber.memoizedProps?.contentEditable === true,
    root,
  );
  return input?.stateNode instanceof HTMLElement ? (input.stateNode as KickEditorElement) : null;
}

export const CHAT_CONTAINER_SELECTOR = '#channel-chatroom, #chatroom';

/** Match elements belonging to the same nearest Kick chat container, falling back to React ancestry when detached. */
export function isSameChatContainer(host: HTMLElement, candidate: HTMLElement): boolean {
  const hostContainer = host.closest(CHAT_CONTAINER_SELECTOR);
  if (hostContainer) return candidate.closest(CHAT_CONTAINER_SELECTOR) === hostContainer;
  const chat = getChatHostFiber(host)?.stateNode;
  return chat instanceof HTMLElement && getChatHostFiber(candidate)?.stateNode === chat;
}

export function getChatSuggestionPanel(
  fiber: ReactFiber,
  host: HTMLElement,
  kind: 'command' | 'emote',
): ReactFiber | null {
  const panel = findFiberParent<Record<string, unknown>>(
    fiber,
    (parent) => parent.memoizedProps?.id === `chat-${kind}-suggestion-panel`,
  );
  return panel?.stateNode instanceof HTMLElement && isSameChatContainer(host, panel.stateNode) ? panel : null;
}

export interface NativeChatInput {
  input: KickEditorElement;
  host: HTMLElement;
  channelSlug: string;
}

/** Keep input features attached to their native chat, including event chats. */
export function watchChatInputs(
  mount: (chat: NativeChatInput) => () => void,
  pageDocument: Document = document,
  routeKey?: (route: KickRoute) => string,
) {
  return watchReactComponents<Record<string, unknown>, NativeChatInput>({
    document: pageDocument,
    hostTestId: 'chat-input',
    identify: (fiber) => {
      // The watcher can yield between indexing this fiber and mounting the input.
      if (fiber.memoizedProps?.['data-testid'] !== 'chat-input' || !(fiber.stateNode instanceof HTMLElement))
        return null;
      const input = fiber.stateNode as KickEditorElement;
      const host = getChatHostFiber(input)?.stateNode;
      if (!(host instanceof HTMLElement)) return null;
      const route = getKickRoute(
        pageDocument.location.pathname,
        pageDocument.location.search,
        pageDocument.location.hostname,
      );
      const channel = findFiberParent<{ channelSlug?: string }>(
        fiber,
        (parent) => typeof parent.memoizedProps?.channelSlug === 'string' && Boolean(parent.memoizedProps.channelSlug),
        80,
      );
      const channelSlug = channel?.memoizedProps?.channelSlug ?? route.channelSlug;
      const key = `${pageDocument.location.pathname}:${channelSlug}`;
      return { key: routeKey ? `${key}:${routeKey(route)}` : key, data: { input, host, channelSlug } };
    },
    hook: (_fiber, chat) => mount(chat),
  });
}
