import type { ChatSurfaceRef } from '~/common/chat/kickChatTree';

type ChatSurfaceKind = 'messages' | 'vod';

export interface KickChatSurfaceRegistry {
  active: () => HTMLElement | null;
  clear: () => void;
  messageRef: (owner: object) => ChatSurfaceRef;
  ownsVodChat: () => boolean;
  vodRef: ChatSurfaceRef;
}

function isVisible(surface: HTMLElement): boolean {
  if (!surface.isConnected) return false;
  const bounds = surface.getBoundingClientRect();
  return bounds.width > 0 && bounds.height > 0;
}

export function createKickChatSurfaceRegistry(
  signal: AbortSignal,
  onSurface: (surface: HTMLElement | null) => void,
): KickChatSurfaceRegistry {
  const messageRefs = new WeakMap<object, ChatSurfaceRef>();
  const mounted = new Map<HTMLElement, ChatSurfaceKind>();
  let activeSurface: HTMLElement | null = null;

  const selectSurface = (): void => {
    if (signal.aborted) return;
    const surface = [...mounted.keys()].reverse().find(isVisible) ?? null;
    if (surface === activeSurface) return;
    activeSurface = surface;
    onSurface(surface);
  };

  const createRef = (kind: ChatSurfaceKind): ChatSurfaceRef => {
    let surface: HTMLElement | null = null;
    return (element): void => {
      if (surface) mounted.delete(surface);
      surface = element instanceof HTMLElement ? element : null;
      if (surface) mounted.set(surface, kind);
      queueMicrotask(selectSurface);
    };
  };

  const vodRef = createRef('vod');
  const ownsVodChat = (): boolean => {
    for (const [surface, kind] of mounted) {
      if (kind === 'vod' && isVisible(surface)) return true;
    }
    return false;
  };

  return {
    active: (): HTMLElement | null => activeSurface,
    clear: (): void => {
      activeSurface = null;
      mounted.clear();
    },
    messageRef: (owner): ChatSurfaceRef => {
      const existing = messageRefs.get(owner);
      if (existing) return existing;
      const ref = createRef('messages');
      messageRefs.set(owner, ref);
      return ref;
    },
    ownsVodChat,
    vodRef,
  };
}
