import { findReactComponent, findFiberParent, getReactFiber } from '~/composables/UseReactHook';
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

export function getChatSuggestionPanel(
  fiber: ReactFiber,
  host: HTMLElement,
  kind: 'command' | 'emote',
): ReactFiber | null {
  const panel = findFiberParent<Record<string, unknown>>(
    fiber,
    (parent) => parent.memoizedProps?.id === `chat-${kind}-suggestion-panel`,
  );
  const chat = getChatHostFiber(host)?.stateNode;
  return panel?.stateNode instanceof HTMLElement && chat instanceof HTMLElement && chat.contains(panel.stateNode)
    ? panel
    : null;
}
