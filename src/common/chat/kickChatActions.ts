import type { NativeThreadBridgeHandle } from '~/common/chat/kickChatTree';
import type { ReactFiber } from '~/types/react';

export interface KickChatActions {
  openThread: (messageId: string) => boolean;
  replyTo: (messageId: string) => boolean;
}

interface NativeMessage {
  id: string;
  entry: unknown;
  message: Record<string, unknown>;
}

interface NativeReplyController {
  editor: { current?: { focus?: () => void } | null } | null;
  setReplyingMessage: (message: Record<string, unknown>) => void;
}

export interface KickChatMessageBridge {
  actions: KickChatActions;
  clear: () => void;
  publish: (messages: unknown[]) => void;
  setChatFiber: (fiber: ReactFiber) => void;
  setThreadBridge: (bridge: NativeThreadBridgeHandle | null) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function getFunctionSource(value: unknown): string {
  return typeof value === 'function' ? Function.prototype.toString.call(value) : '';
}

function getNativeMessage(entry: unknown): NativeMessage | null {
  const record = isRecord(entry) ? entry : null;
  const message = record && isRecord(record.data) ? record.data : record;
  return message && typeof message.id === 'string' ? { id: message.id, entry, message } : null;
}

function findNativeReplyController(firstFiber: ReactFiber): NativeReplyController | null {
  let root = firstFiber;
  while (root.return) root = root.return;

  const fibers = [root];
  const visited = new Set<ReactFiber>();
  while (fibers.length) {
    const fiber = fibers.pop();
    if (!fiber || visited.has(fiber)) continue;
    visited.add(fiber);
    if (fiber.sibling) fibers.push(fiber.sibling);
    if (fiber.child) fibers.push(fiber.child);

    const componentSource = getFunctionSource(fiber.elementType);
    if (!componentSource.includes('currentReplyingMessage') || !componentSource.includes('setReplyingMessage'))
      continue;

    let editor: NativeReplyController['editor'] = null;
    let hook = fiber.memoizedState;
    while (hook) {
      const value = hook.memoizedState;
      if (
        isRecord(value) &&
        'current' in value &&
        (value.current === null || (isRecord(value.current) && typeof value.current.focus === 'function'))
      ) {
        editor = value as NativeReplyController['editor'];
      }
      if (getFunctionSource(value).includes('currentReplyingMessage')) {
        return { editor, setReplyingMessage: value as NativeReplyController['setReplyingMessage'] };
      }
      hook = hook.next;
    }
  }
  return null;
}

export function createKickChatMessageBridge(onMessages: (messages: unknown[]) => void): KickChatMessageBridge {
  const messages = new Map<string, NativeMessage>();
  let chatFiber: ReactFiber | null = null;
  let threadBridge: NativeThreadBridgeHandle | null = null;

  const actions: KickChatActions = {
    openThread: (messageId): boolean => {
      const entry = messages.get(messageId)?.entry;
      if (!entry || !threadBridge) return false;
      threadBridge.open(entry);
      return true;
    },
    replyTo: (messageId): boolean => {
      const message = messages.get(messageId)?.message;
      const controller = chatFiber ? findNativeReplyController(chatFiber) : null;
      if (!message || !controller) return false;
      controller.setReplyingMessage(message);
      controller.editor?.current?.focus?.();
      return true;
    },
  };

  return {
    actions,
    clear: (): void => {
      messages.clear();
      chatFiber = null;
      threadBridge = null;
    },
    publish: (entries): void => {
      messages.clear();
      for (const entry of entries) {
        const nativeMessage = getNativeMessage(entry);
        if (nativeMessage) messages.set(nativeMessage.id, nativeMessage);
      }
      onMessages(entries);
    },
    setChatFiber: (fiber): void => {
      chatFiber = fiber;
    },
    setThreadBridge: (bridge): void => {
      threadBridge = bridge;
    },
  };
}
