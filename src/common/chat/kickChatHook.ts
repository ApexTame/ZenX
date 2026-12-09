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
import { findFiberParent, findReactFiberParent } from '~/composables/UseReactHook';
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

function getMessageListOwner(ref: unknown, fallback: object): object {
  return ref && (typeof ref === 'object' || typeof ref === 'function') ? ref : fallback;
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

  const isSupportedRoute = (): boolean =>
    getKickRoute(location.pathname, location.search, location.hostname).kind !== 'unknown';

  const watchForChat = (): void => {
    if (abortController.signal.aborted) return;
    if (!isSupportedRoute()) {
      observer.disconnect();
      return;
    }
    observer.observe(document.documentElement, { childList: true, subtree: true });
    schedule();
  };

  const surfaces = createKickChatSurfaceRegistry(abortController.signal, (surface): void => {
    if (surface) observer.disconnect();
    else watchForChat();
    onSurface(surface);
  });

  const wrapRenderer = (original: KickRenderFunction): KickRenderFunction => {
    const fallbackOwner = {};
    return function zenxChatRenderer(this: unknown, props: KickMessageListProps, ref?: unknown): unknown {
      if (abortController.signal.aborted || !isKickMessageListProps(props)) return original.call(this, props, ref);

      const route = getKickRoute(location.pathname, location.search, location.hostname);
      if (route.kind === 'unknown') return original.call(this, props, ref);

      const owner = getMessageListOwner(ref, fallbackOwner);
      if (owner !== mainMessageListOwner) {
        if (!isMainMessageList(props)) return original.call(this, props, ref);
        mainMessageListOwner = owner;
      }

      messageBridge.publish(props.messages ?? []);
      // Keep Kick's hooks intact while skipping TanStack Virtual item rendering and auto-scroll work.
      const nativeElement = original.call(
        this,
        { ...props, messages: EMPTY_MESSAGES, isPaused: true, onHoverChange: undefined },
        ref,
      );
      const symbol = findReactElementSymbol(nativeElement);
      const replacements = [];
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
    if (!isSupportedRoute()) {
      observer.disconnect();
      return;
    }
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
    if (fiber.ref && (typeof fiber.ref === 'object' || typeof fiber.ref === 'function')) {
      mainMessageListOwner = fiber.ref;
    }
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
    sync: (): void => {
      if (!surfaces.active()) watchForChat();
      else if (!isSupportedRoute()) observer.disconnect();
    },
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
