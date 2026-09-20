import { createKickChatMessageBridge } from '~/common/chat/kickChatActions';
import type { KickChatActions } from '~/common/chat/kickChatActions';
import { createKickChatPatchRegistry } from '~/common/chat/kickChatPatches';
import { createKickChatSurfaceRegistry } from '~/common/chat/kickChatSurfaces';
import {
  createChatSurfaceElement,
  createNativeThreadBridgeElement,
  createVodChatElements,
  findReactElementSymbol,
  isKickMessageListProps,
  isKickVodChatProps,
  replaceKickMessageList,
} from '~/common/chat/kickChatTree';
import type {
  KickMessageListProps,
  KickRenderFunction,
  KickVodChatProps,
  KickVodRenderFunction,
} from '~/common/chat/kickChatTree';
import { getKickRoute } from '~/common/kickRoute';
import { log } from '~/lib/logger';
import type { ReactFiber } from '~/types/react';

export type { KickChatActions } from '~/common/chat/kickChatActions';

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
  return findFiberParent(getReactFiber(element), matches, traversalLimit);
}

function findFiberParent<Props extends object>(
  firstFiber: ReactFiber | null,
  matches: (fiber: ReactFiber<Props>) => boolean,
  traversalLimit = 20,
): ReactFiber<Props> | null {
  let fiber = firstFiber;

  for (let depth = 0; fiber && depth <= traversalLimit; depth += 1) {
    const candidate = fiber as ReactFiber<Props>;
    if (candidate.elementType && matches(candidate)) return candidate;
    fiber = fiber.return;
  }

  return null;
}

interface KickChatHookOptions {
  onMessages: (messages: unknown[]) => void;
  onSurface: (element: HTMLElement | null) => void;
}

export interface KickChatHook {
  actions: KickChatActions;
  stop: () => void;
}

function getMessageListOwner(props: KickMessageListProps): object {
  const owner = props.id;
  return owner && (typeof owner === 'object' || typeof owner === 'function') ? owner : props;
}

function isMainMessageList(props: KickMessageListProps): boolean {
  return 'scrollDisabled' in props || 'smoothScroll' in props;
}

export function hookKickChat({ onMessages, onSurface }: KickChatHookOptions): KickChatHook {
  const abortController = new AbortController();
  const messageBridge = createKickChatMessageBridge(onMessages);
  const patches = createKickChatPatchRegistry();
  let mainMessageListOwner: object | null = null;
  let syncPending = false;

  const schedule = (): void => {
    if (abortController.signal.aborted || syncPending) return;
    syncPending = true;
    queueMicrotask(synchronize);
  };
  const observer = new MutationObserver(schedule);

  const watchForChat = (): void => {
    if (abortController.signal.aborted) return;
    observer.observe(document.documentElement, { childList: true, subtree: true });
    schedule();
  };

  const surfaces = createKickChatSurfaceRegistry(abortController.signal, (surface): void => {
    if (surface) observer.disconnect();
    else watchForChat();
    onSurface(surface);
  });

  const wrapRenderer = (original: KickRenderFunction): KickRenderFunction => {
    return function zenxChatRenderer(this: unknown, props: KickMessageListProps, ref?: unknown): unknown {
      const nativeElement = original.call(this, props, ref);
      if (abortController.signal.aborted || !isKickMessageListProps(props)) return nativeElement;

      const owner = getMessageListOwner(props);
      if (owner !== mainMessageListOwner) {
        if (!isMainMessageList(props)) return nativeElement;
        mainMessageListOwner = owner;
      }

      messageBridge.publish(props.messages ?? []);
      const symbol = findReactElementSymbol(nativeElement);
      const replacements = [];
      const route = getKickRoute(location.pathname, location.search, location.hostname);
      if (route.kind !== 'vod' || !surfaces.ownsVodChat()) {
        replacements.push(createChatSurfaceElement(symbol, surfaces.messageRef(owner)));
      }
      if (props.children) {
        replacements.push(createNativeThreadBridgeElement(symbol, props.children, messageBridge.setThreadBridge));
      }
      return replaceKickMessageList(nativeElement, replacements).node;
    };
  };

  const wrapVodRenderer = (original: KickVodRenderFunction): KickVodRenderFunction => {
    return function zenxVodChatRenderer(this: unknown, props: KickVodChatProps): unknown {
      const nativeElement = original.call(this, props);
      if (abortController.signal.aborted || !isKickVodChatProps(props)) return nativeElement;
      return createVodChatElements(nativeElement, findReactElementSymbol(nativeElement), surfaces.vodRef);
    };
  };

  const synchronize = (): void => {
    syncPending = false;
    if (abortController.signal.aborted) return;
    const chatroom = surfaces.active()?.closest('#chatroom-messages') ?? document.getElementById('chatroom-messages');
    if (!chatroom) return;
    const messageList = chatroom.firstElementChild instanceof HTMLElement ? chatroom.firstElementChild : chatroom;

    const fiber = findReactFiberParent<KickMessageListProps>(
      messageList,
      (candidate) => isKickMessageListProps(candidate.pendingProps) || isKickMessageListProps(candidate.memoizedProps),
      20,
    );
    if (!fiber) return;

    const props = isKickMessageListProps(fiber.pendingProps) ? fiber.pendingProps : fiber.memoizedProps;
    if (!isKickMessageListProps(props)) return;
    mainMessageListOwner = getMessageListOwner(props);
    if (!patches.patchMessages(fiber, wrapRenderer)) return;

    const vodOwner = findFiberParent<KickVodChatProps>(
      fiber.return,
      (candidate) => isKickVodChatProps(candidate.pendingProps) || isKickVodChatProps(candidate.memoizedProps),
      8,
    );
    if (vodOwner) patches.patchVod(vodOwner, wrapVodRenderer);

    messageBridge.setChatFiber(fiber);
    messageBridge.publish(props.messages ?? []);
  };

  watchForChat();

  return {
    actions: messageBridge.actions,
    stop: (): void => {
      abortController.abort();
      messageBridge.clear();
      surfaces.clear();
      observer.disconnect();
      patches.restore();
      log.debug('Kick chat React hook removed (site/kick)');
    },
  };
}
