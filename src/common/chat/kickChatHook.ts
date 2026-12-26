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
import { findFiberParent, findReactFiberParent, getCurrentReactFiber } from '~/composables/UseReactHook';
import { log } from '~/lib/logger';

export type { KickChatActions } from '~/common/chat/kickChatActions';

interface KickChatHookOptions {
  onMessages: (messages: unknown[]) => void;
  onSurface: (element: HTMLElement | null) => void;
}

export interface KickChatHook {
  actions: KickChatActions;
  sync: () => void;
  stop: () => void;
}

const EMPTY_MESSAGES: unknown[] = [];

function getMessageListOwner(ref: unknown): object | null {
  return ref && (typeof ref === 'object' || typeof ref === 'function') ? ref : null;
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

  const releaseChat = (): void => {
    mainMessageListOwner = null;
    messageBridge.clear();
    patches.restore();
  };

  const schedule = (): void => {
    if (abortController.signal.aborted || syncPending) return;
    syncPending = true;
    queueMicrotask(synchronize);
  };
  const observer = new MutationObserver(schedule);

  const isSupportedRoute = (): boolean =>
    getKickRoute(location.pathname, location.search, location.hostname).kind !== 'unknown';

  const watchForChat = (): void => {
    if (abortController.signal.aborted) return;
    if (!isSupportedRoute()) {
      observer.disconnect();
      releaseChat();
      return;
    }
    if (!surfaces.active()?.isConnected) observer.observe(document.documentElement, { childList: true, subtree: true });
    schedule();
  };

  const surfaces = createKickChatSurfaceRegistry(abortController.signal, (surface): void => {
    if (surface) observer.disconnect();
    else watchForChat();
    onSurface(surface);
  });

  const wrapRenderer = (original: KickRenderFunction): KickRenderFunction => {
    const fallbackOwner = {};
    let replaced = false;
    return function zenxChatRenderer(this: unknown, props: KickMessageListProps, ref?: unknown): unknown {
      if (abortController.signal.aborted || !isKickMessageListProps(props)) return original.call(this, props, ref);

      const route = getKickRoute(location.pathname, location.search, location.hostname);
      if (route.kind === 'unknown') return original.call(this, props, ref);

      const owner = getMessageListOwner(ref) ?? fallbackOwner;
      if (owner !== mainMessageListOwner) {
        if (!isMainMessageList(props)) return original.call(this, props, ref);
        mainMessageListOwner = owner;
      }

      messageBridge.publish(props.messages ?? []);
      // Only skip Kick's virtual list after confirming we can replace it. Its renderer runs hooks.
      const nativeProps = replaced
        ? { ...props, messages: EMPTY_MESSAGES, isPaused: true, onHoverChange: undefined }
        : props;
      const nativeElement = original.call(this, nativeProps, ref);
      const symbol = findReactElementSymbol(nativeElement);
      const replacements = [];
      if (route.kind !== 'vod' || !surfaces.ownsVodChat()) {
        replacements.push(createChatSurfaceElement(symbol, surfaces.messageRef(owner)));
      }
      if (props.children) {
        replacements.push(createNativeThreadBridgeElement(symbol, props.children, messageBridge.setThreadBridge));
      }
      const result = replaceKickMessageList(nativeElement, replacements);
      replaced = result.replaced;
      return result.node;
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
    if (!isSupportedRoute()) {
      observer.disconnect();
      releaseChat();
      return;
    }
    const active = surfaces.active();
    const chatroom =
      (active?.isConnected ? active.closest('#chatroom-messages') : null) ??
      document.getElementById('chatroom-messages');
    if (!chatroom) return releaseChat();
    const messageList = chatroom.firstElementChild instanceof HTMLElement ? chatroom.firstElementChild : chatroom;

    const owner = findReactFiberParent<KickMessageListProps>(
      messageList,
      (candidate) => isKickMessageListProps(candidate.pendingProps) || isKickMessageListProps(candidate.memoizedProps),
      20,
    );
    if (!owner) return releaseChat();

    const fiber = getCurrentReactFiber(owner);
    const props = isKickMessageListProps(fiber.pendingProps) ? fiber.pendingProps : fiber.memoizedProps;
    if (!isKickMessageListProps(props) || !patches.patchMessages(fiber, wrapRenderer)) return releaseChat();
    mainMessageListOwner = getMessageListOwner(fiber.ref);

    const vodOwner = findFiberParent<KickVodChatProps>(
      fiber.return,
      (candidate) => isKickVodChatProps(candidate.pendingProps) || isKickVodChatProps(candidate.memoizedProps),
      8,
    );
    patches.patchVod(vodOwner, wrapVodRenderer);

    messageBridge.setChatFiber(fiber);
    messageBridge.publish(props.messages ?? []);
  };

  watchForChat();

  return {
    actions: messageBridge.actions,
    sync: watchForChat,
    stop: (): void => {
      abortController.abort();
      releaseChat();
      surfaces.clear();
      observer.disconnect();
      log.debug('Kick chat React hook removed (site/kick)');
    },
  };
}
