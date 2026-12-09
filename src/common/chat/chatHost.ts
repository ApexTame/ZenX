import { findReactComponent, findFiberParent, getReactFiber, watchReactComponents } from '~/composables/UseReactHook';
import { getKickRoute } from '~/common/kickRoute';
import type { KickEditorElement } from '~/types/editor';
import type { ReactFiber } from '~/composables/UseReactHook';

/** Resolve the editor belonging to this Kick chat, including event chats. */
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

const chatContainerSelector = '#channel-chatroom, #chatroom';

export function getChatSuggestionPanel(
  fiber: ReactFiber,
  host: HTMLElement,
  kind: 'command' | 'emote',
): ReactFiber | null {
  const panel = findFiberParent<Record<string, unknown>>(
    fiber,
    (parent) => parent.memoizedProps?.id === `chat-${kind}-suggestion-panel`,
  );
  if (!(panel?.stateNode instanceof HTMLElement)) return null;
  const hostContainer = host.closest(chatContainerSelector);
  if (hostContainer) {
    return panel.stateNode.closest(chatContainerSelector) === hostContainer ? panel : null;
  }
  const chat = getChatHostFiber(host)?.stateNode;
  return chat instanceof HTMLElement && getChatHostFiber(panel.stateNode)?.stateNode === chat ? panel : null;
}

export interface NativeChatInput {
  input: KickEditorElement;
  host: HTMLElement;
  channelSlug: string;
}

/** Keep input features attached to their native chat, including event chats. */
export function watchChatInputs(mount: (chat: NativeChatInput) => () => void, pageDocument: Document = document) {
  return watchReactComponents<Record<string, unknown>, NativeChatInput>({
    document: pageDocument,
    filter: 'host',
    identify: (fiber) => {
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
      return { key: `${pageDocument.location.pathname}:${channelSlug}`, data: { input, host, channelSlug } };
    },
    hook: (_fiber, chat) => mount(chat),
  });
}
