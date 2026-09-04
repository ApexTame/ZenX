import { findReactFiberParent } from '~/common/reactFiber';
import { log } from '~/common/logger';
import type { ReactFiber } from '~/types/react';
import {
  createChatSurfaceElement,
  findReactElementSymbol,
  isKickMessageListProps,
  replaceKickMessageList,
} from '~/app/chat/kickChatTree';
import type { ChatSurfaceRef, KickMessageListProps, KickRenderFunction } from '~/app/chat/kickChatTree';

interface ForwardRefType {
  render: KickRenderFunction;
}

interface KickChatHookOptions {
  onMessages: (messages: unknown[]) => void;
  onSurface: (element: HTMLElement | null) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isForwardRefType(value: unknown): value is ForwardRefType {
  return isRecord(value) && typeof value.render === 'function';
}

export function hookKickChat({ onMessages, onSurface }: KickChatHookOptions): () => void {
  const patchedRenderers = new Map<ForwardRefType, KickRenderFunction>();
  const patchedFibers = new Map<ReactFiber<KickMessageListProps>, KickRenderFunction>();
  let scheduledFrame = 0;
  let observer: MutationObserver | null = null;
  let stopped = false;

  const schedule = (): void => {
    if (!scheduledFrame) scheduledFrame = requestAnimationFrame(synchronize);
  };

  const watchForChat = (): void => {
    if (stopped || !observer) return;
    observer.observe(document.documentElement, { childList: true, subtree: true });
    schedule();
  };

  const surfaceRef: ChatSurfaceRef = (element): void => {
    const surface = element instanceof HTMLElement ? element : null;
    if (surface) observer?.disconnect();
    else watchForChat();
    onSurface(surface);
  };

  const wrapRenderer = (original: KickRenderFunction): KickRenderFunction => {
    return function zenxChatRenderer(this: unknown, props: KickMessageListProps, ref?: unknown): unknown {
      const nativeElement = original.call(this, props, ref);
      if (!isKickMessageListProps(props)) return nativeElement;

      onMessages(props.messages ?? []);
      const surface = createChatSurfaceElement(findReactElementSymbol(nativeElement), surfaceRef);
      return replaceKickMessageList(nativeElement, surface).node;
    };
  };

  const patchFiber = (fiber: ReactFiber<KickMessageListProps>): boolean => {
    if (isForwardRefType(fiber.elementType)) {
      const type = fiber.elementType;
      if (patchedRenderers.has(type)) return true;
      const original = type.render;
      type.render = wrapRenderer(original);
      patchedRenderers.set(type, original);
      return true;
    }

    if (typeof fiber.type !== 'function' || patchedFibers.has(fiber)) return patchedFibers.has(fiber);
    const original = fiber.type as KickRenderFunction;
    const wrapped = wrapRenderer(original);
    fiber.type = wrapped;
    if (fiber.alternate) fiber.alternate.type = wrapped;
    patchedFibers.set(fiber, original);
    return true;
  };

  const synchronize = (): void => {
    scheduledFrame = 0;
    const chatroom = document.querySelector('#chatroom-messages');
    if (!chatroom) return;
    const anchor = chatroom.querySelector('.no-scrollbar.relative') ?? chatroom;
    const fiber = findReactFiberParent<KickMessageListProps>(
      anchor,
      (candidate) => isKickMessageListProps(candidate.pendingProps) || isKickMessageListProps(candidate.memoizedProps),
      20,
    );
    if (!fiber || !patchFiber(fiber)) return;

    const props = isKickMessageListProps(fiber.pendingProps) ? fiber.pendingProps : fiber.memoizedProps;
    if (isKickMessageListProps(props)) onMessages(props.messages ?? []);
  };

  observer = new MutationObserver(schedule);
  watchForChat();

  return (): void => {
    stopped = true;
    if (scheduledFrame) cancelAnimationFrame(scheduledFrame);
    observer?.disconnect();
    patchedRenderers.forEach((original, type) => {
      type.render = original;
    });
    patchedFibers.forEach((original, fiber) => {
      fiber.type = original;
      if (fiber.alternate) fiber.alternate.type = original;
    });
    log.debug('Kick chat React hook removed (site/kick)');
  };
}
