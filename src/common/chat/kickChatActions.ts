import type { NativeThreadBridgeHandle } from '~/common/chat/kickChatTree';
import { getCurrentReactFiber } from '~/composables/UseReactHook';
import type { ReactFiber } from '~/composables/UseReactHook';
import type { ChatMessage } from '~/types/chat';

export interface KickChatActions {
  openThread: (message: ChatMessage) => boolean;
  replyTo: (message: ChatMessage) => boolean;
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

function isChatHost(fiber: ReactFiber): boolean {
  const id = isRecord(fiber.memoizedProps) ? fiber.memoizedProps.id : null;
  return id === 'chatroom' || id === 'channel-chatroom';
}

function channelSlug(fiber: ReactFiber): string | null {
  const slug = isRecord(fiber.memoizedProps) ? fiber.memoizedProps.channelSlug : null;
  return typeof slug === 'string' && slug ? slug.toLowerCase() : null;
}

function* chatBranch(scope: ReactFiber, skip?: ReactFiber): Generator<ReactFiber> {
  const pending = [scope];
  const visited = new Set<ReactFiber>();
  while (pending.length) {
    const fiber = pending.pop()!;
    if (visited.has(fiber)) continue;
    visited.add(fiber);
    if (fiber !== scope && fiber.sibling) pending.push(fiber.sibling);
    if (fiber === skip || (fiber !== scope && isChatHost(fiber))) continue;
    if (fiber.child) pending.push(fiber.child);
    yield fiber;
  }
}

function* chatActionFibers(firstFiber: ReactFiber): Generator<ReactFiber> {
  const current = getCurrentReactFiber(firstFiber);
  let host: ReactFiber | null = null;
  let channel: string | null = null;
  let root = current;
  for (let parent: ReactFiber | null = current; parent; parent = parent.return) {
    if (!host && isChatHost(parent)) host = parent;
    channel ??= channelSlug(parent);
    root = parent;
  }

  const scope = host ?? current;
  yield* chatBranch(scope);

  // Kick can put a controller outside the chat. Only accept providers for this channel.
  if (!channel || scope === root) return;
  for (const fiber of chatBranch(root, scope)) {
    if (channelSlug(fiber) === channel) yield fiber;
  }
}

function getNativeMessage(entry: unknown): NativeMessage | null {
  const record = isRecord(entry) ? entry : null;
  const message = record && isRecord(record.data) ? record.data : record;
  return message && typeof message.id === 'string' ? { id: message.id, entry, message } : null;
}

interface NativeThreadRequest {
  thread_parent_id: string;
  scroll_target_id: string;
}

function findNativeThreadAction(firstFiber: ReactFiber): ((request: NativeThreadRequest) => void) | null {
  for (const fiber of chatActionFibers(firstFiber)) {
    if (!getFunctionSource(fiber.type).includes('ChatThreadOpen')) continue;
    let hook = fiber.memoizedState;
    while (hook) {
      const callback = Array.isArray(hook.memoizedState) ? hook.memoizedState[0] : hook.memoizedState;
      const source = getFunctionSource(callback);
      if (
        source.includes('.openThread(') &&
        source.includes('thread_parent_id') &&
        source.includes('scroll_target_id')
      ) {
        return callback as (request: NativeThreadRequest) => void;
      }
      hook = hook.next;
    }
  }
  return null;
}

function findNativeReplyController(firstFiber: ReactFiber): NativeReplyController | null {
  for (const fiber of chatActionFibers(firstFiber)) {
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
  let latestEntries: unknown[] = [];
  let chatFiber: ReactFiber | null = null;
  let threadBridge: NativeThreadBridgeHandle | null = null;

  const findLatestNativeMessage = (id: string): NativeMessage | null => {
    for (let index = latestEntries.length - 1; index >= 0; index--) {
      const nativeMessage = getNativeMessage(latestEntries[index]);
      if (nativeMessage?.id === id) return nativeMessage;
    }
    return null;
  };

  const actions: KickChatActions = {
    openThread: (message): boolean => {
      const { threadId, messageId } = message.reply ?? {};
      const open = threadId && messageId && chatFiber ? findNativeThreadAction(chatFiber) : null;
      if (open && threadId && messageId) {
        open({ thread_parent_id: threadId, scroll_target_id: messageId });
        return true;
      }
      const entry = findLatestNativeMessage(message.id)?.entry;
      if (!entry || !threadBridge) return false;
      threadBridge.open(entry);
      return true;
    },
    replyTo: (message): boolean => {
      // HTTP/Pusher can confirm a message before Kick's native message list catches up.
      const nativeMessage = findLatestNativeMessage(message.id)?.message ?? {
        id: message.id,
        content: message.content,
        created_at: message.createdAt,
        sender: message.sender,
        type: message.reply ? 'reply' : 'message',
        ...(message.reply?.threadId ? { thread_parent_id: message.reply.threadId } : {}),
      };
      const controller = chatFiber ? findNativeReplyController(chatFiber) : null;
      if (!controller) return false;
      controller.setReplyingMessage(nativeMessage);
      controller.editor?.current?.focus?.();
      return true;
    },
  };

  return {
    actions,
    clear: (): void => {
      latestEntries = [];
      chatFiber = null;
      threadBridge = null;
    },
    publish: (entries): void => {
      if (entries === latestEntries) return;
      latestEntries = entries;
      onMessages(entries);
    },
    setChatFiber: (fiber): void => {
      if (chatFiber && chatFiber !== fiber && chatFiber !== fiber.alternate) {
        latestEntries = [];
        threadBridge = null;
      }
      chatFiber = fiber;
    },
    setThreadBridge: (bridge): void => {
      threadBridge = bridge;
    },
  };
}
