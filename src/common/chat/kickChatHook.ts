import { log } from '~/lib/logger';
import type { ReactFiber } from '~/types/react';
import {
  createChatSurfaceElement,
  createNativeThreadBridgeElement,
  findReactElementSymbol,
  isKickMessageListProps,
  replaceKickMessageList,
} from '~/common/chat/kickChatTree';
import type {
  ChatSurfaceRef,
  KickMessageListProps,
  KickRenderFunction,
  NativeThreadBridgeHandle,
  NativeThreadBridgeRef,
} from '~/common/chat/kickChatTree';

const reactFiberPrefixes = ['__reactFiber$', '__reactInternalInstance$'];

export function getReactFiber(element: Element): ReactFiber | null {
  for (const key in element) {
    if (reactFiberPrefixes.some((prefix) => key.startsWith(prefix))) {
      return Reflect.get(element, key) as ReactFiber;
    }
  }
  return null;
}

export function findReactFiberParent<Props extends object>(
  element: Element,
  matches: (fiber: ReactFiber<Props>) => boolean,
  traversalLimit = 20,
): ReactFiber<Props> | null {
  let fiber = getReactFiber(element);

  for (let depth = 0; fiber && depth <= traversalLimit; depth += 1) {
    const candidate = fiber as ReactFiber<Props>;
    if (candidate.elementType && matches(candidate)) return candidate;
    fiber = fiber.return;
  }

  return null;
}

interface ForwardRefType {
  render: KickRenderFunction;
}

interface KickChatHookOptions {
  onMessages: (messages: unknown[]) => void;
  onSurface: (element: HTMLElement | null) => void;
}

export interface KickChatActions {
  openThread: (messageId: string) => boolean;
  replyTo: (messageId: string) => boolean;
}

export interface KickChatHook {
  actions: KickChatActions;
  stop: () => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isForwardRefType(value: unknown): value is ForwardRefType {
  return isRecord(value) && typeof value.render === 'function';
}

function getMessageId(value: unknown): string | null {
  const entry = isRecord(value) ? value : null;
  const message = entry && isRecord(entry.data) ? entry.data : entry;
  return message && typeof message.id === 'string' ? message.id : null;
}

function getNativeMessage(value: unknown): Record<string, unknown> | null {
  const entry = isRecord(value) ? value : null;
  const message = entry && isRecord(entry.data) ? entry.data : entry;
  return message && typeof message.id === 'string' ? message : null;
}

interface NativeReplyController {
  editor: { current?: { focus?: () => void } | null } | null;
  setReplyingMessage: (message: Record<string, unknown>) => void;
}

function getFunctionSource(value: unknown): string {
  return typeof value === 'function' ? Function.prototype.toString.call(value) : '';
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

export function hookKickChat({ onMessages, onSurface }: KickChatHookOptions): KickChatHook {
  const patchedFibers = new Map<ReactFiber<KickMessageListProps>, unknown>();
  let messagesById = new Map<string, { entry: unknown; message: Record<string, unknown> }>();
  let nativeReplyController: NativeReplyController | null = null;
  let nativeThreadBridge: NativeThreadBridgeHandle | null = null;
  let mainChatFiber: ReactFiber | null = null;
  let scheduledFrame = 0;
  let observer: MutationObserver | null = null;
  let stopped = false;

  const publishMessages = (messages: unknown[]): void => {
    messagesById = new Map(
      messages.flatMap((entry) => {
        const messageId = getMessageId(entry);
        const message = getNativeMessage(entry);
        return messageId && message ? [[messageId, { entry, message }]] : [];
      }),
    );
    onMessages(messages);
  };

  const actions: KickChatActions = {
    openThread: (messageId): boolean => {
      const entry = messagesById.get(messageId)?.entry;
      if (!entry || !nativeThreadBridge) return false;
      nativeThreadBridge.open(entry);
      return true;
    },
    replyTo: (messageId): boolean => {
      const message = messagesById.get(messageId)?.message;
      if (!nativeReplyController && mainChatFiber) {
        nativeReplyController = findNativeReplyController(mainChatFiber);
      }
      if (!message || !nativeReplyController) return false;
      nativeReplyController.setReplyingMessage(message);
      nativeReplyController.editor?.current?.focus?.();
      return true;
    },
  };

  const schedule = (): void => {
    if (!stopped && !scheduledFrame) scheduledFrame = requestAnimationFrame(synchronize);
  };

  const watchForChat = (): void => {
    if (stopped || !observer) return;
    observer.observe(document.documentElement, { childList: true, subtree: true });
    schedule();
  };

  const surfaceRef: ChatSurfaceRef = (element): void => {
    if (stopped) return;
    const surface = element instanceof HTMLElement ? element : null;
    if (surface) observer?.disconnect();
    else watchForChat();
    onSurface(surface);
  };

  const threadBridgeRef: NativeThreadBridgeRef = (bridge): void => {
    nativeThreadBridge = bridge;
  };

  const wrapRenderer = (original: KickRenderFunction): KickRenderFunction => {
    return function zenxChatRenderer(this: unknown, props: KickMessageListProps, ref?: unknown): unknown {
      const nativeElement = original.call(this, props, ref);
      if (stopped || !isKickMessageListProps(props)) return nativeElement;

      publishMessages(props.messages ?? []);
      const symbol = findReactElementSymbol(nativeElement);
      const surface = createChatSurfaceElement(symbol, surfaceRef);
      const renderMessage = props.children;
      if (!renderMessage) return replaceKickMessageList(nativeElement, [surface]).node;
      const threadBridge = createNativeThreadBridgeElement(symbol, renderMessage, threadBridgeRef);
      return replaceKickMessageList(nativeElement, [surface, threadBridge]).node;
    };
  };

  const patchFiber = (fiber: ReactFiber<KickMessageListProps>): boolean => {
    if (patchedFibers.has(fiber)) return true;

    if (isForwardRefType(fiber.type)) {
      const originalType = fiber.type;
      const wrappedType: ForwardRefType = { ...originalType, render: wrapRenderer(originalType.render) };
      fiber.type = wrappedType;
      patchedFibers.set(fiber, originalType);
      if (fiber.alternate) {
        fiber.alternate.type = wrappedType;
        patchedFibers.set(fiber.alternate, originalType);
      }
      return true;
    }

    if (typeof fiber.type !== 'function') return false;
    const original = fiber.type as KickRenderFunction;
    const wrapped = wrapRenderer(original);
    fiber.type = wrapped;
    patchedFibers.set(fiber, original);
    if (fiber.alternate) {
      fiber.alternate.type = wrapped;
      patchedFibers.set(fiber.alternate, original);
    }
    return true;
  };

  const synchronize = (): void => {
    scheduledFrame = 0;
    if (stopped) return;
    const chatroom = document.querySelector('#chatroom-messages');
    if (!chatroom) return;
    const anchor = chatroom.querySelector(':scope > .no-scrollbar.relative') ?? chatroom;
    const fiber = findReactFiberParent<KickMessageListProps>(
      anchor,
      (candidate) => isKickMessageListProps(candidate.pendingProps) || isKickMessageListProps(candidate.memoizedProps),
      20,
    );
    if (!fiber) return;

    const props = isKickMessageListProps(fiber.pendingProps) ? fiber.pendingProps : fiber.memoizedProps;
    if (!isKickMessageListProps(props)) return;
    if (!patchFiber(fiber)) return;

    mainChatFiber = fiber;
    nativeReplyController ??= findNativeReplyController(fiber);
    publishMessages(props.messages ?? []);
  };

  observer = new MutationObserver(schedule);
  watchForChat();

  return {
    actions,
    stop: (): void => {
      stopped = true;
      messagesById.clear();
      nativeReplyController = null;
      nativeThreadBridge = null;
      mainChatFiber = null;
      if (scheduledFrame) cancelAnimationFrame(scheduledFrame);
      observer?.disconnect();
      patchedFibers.forEach((originalType, fiber) => {
        fiber.type = originalType;
      });
      log.debug('Kick chat React hook removed (site/kick)');
    },
  };
}
