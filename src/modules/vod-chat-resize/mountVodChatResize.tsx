import { createRoot } from 'react-dom/client';
import { getKickRoute } from '~/common/kickRoute';
import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import { VodChatResizeHandle } from '~/modules/vod-chat-resize/VodChatResizeHandle';
import {
  clampVodChatWidth,
  getInitialChatWidth,
  parseVodChatWidth,
  VodChatDefaultWidthSettingId,
  VodChatWidthSettingId,
} from '~/modules/vod-chat-resize/vodChatResize';

const nativeWidthSelector = '[aria-label="Chat window width"] [role="radio"]';

interface MountedChat {
  chat: HTMLElement;
  nativeHandle: HTMLElement | null;
  parent: HTMLElement;
  previousWidth: string;
  previousWidthPriority: string;
}

interface ResizableChat {
  chat: HTMLElement;
  nativeHandle: HTMLElement | null;
  parent: HTMLElement;
}

function findResizableChat(): ResizableChat | null {
  const route = getKickRoute(window.location.pathname, window.location.search, window.location.hostname);
  if (route.kind !== 'channel' && route.kind !== 'vod') return null;

  const chat = document.getElementById('channel-chatroom');
  const parent = chat?.parentElement;
  if (!(chat instanceof HTMLElement) || !(parent instanceof HTMLElement)) return null;

  return {
    chat,
    nativeHandle: parent.querySelector<HTMLElement>(':scope > [aria-label="Resize chatroom"]'),
    parent,
  };
}

function readStoredWidth(value: unknown): number | null {
  return typeof value === 'string' && value.trim() ? parseVodChatWidth(value) : null;
}

function readKickWidth(chat: HTMLElement): number {
  const kickWidth = getComputedStyle(document.documentElement).getPropertyValue('--chat-width');
  return getInitialChatWidth(kickWidth, chat.getBoundingClientRect().width);
}

function readNativeWidth(target: EventTarget | null): number | null {
  if (!(target instanceof Element)) return null;
  const button = target.closest<HTMLButtonElement>(nativeWidthSelector);
  const width = Number(button?.value);
  return button && Number.isFinite(width) ? clampVodChatWidth(width) : null;
}

export function mountVodChatResize(resizeEnabled: boolean): () => void {
  const host = document.createElement('div');
  host.className = 'zenx-vod-chat-resize-root';
  const root = createRoot(host);
  let mountedChat: MountedChat | null = null;
  let animationFrame = 0;
  let defaultWidth = readStoredWidth(readModuleSetting(VodChatDefaultWidthSettingId));
  let customWidth = readStoredWidth(readModuleSetting(VodChatWidthSettingId));

  if (defaultWidth === null && customWidth !== null) {
    defaultWidth = customWidth;
    void setModuleSetting(VodChatDefaultWidthSettingId, String(defaultWidth));
  }

  const getEffectiveWidth = (chat: HTMLElement): number => {
    if (defaultWidth === null) {
      defaultWidth = readKickWidth(chat);
      void setModuleSetting(VodChatDefaultWidthSettingId, String(defaultWidth));
    }

    if (customWidth === null) {
      customWidth = defaultWidth;
      void setModuleSetting(VodChatWidthSettingId, String(customWidth));
    }

    return customWidth;
  };

  const restoreChat = (mounted: MountedChat): void => {
    const { chat, nativeHandle, parent, previousWidth, previousWidthPriority } = mounted;
    chat.classList.remove('zenx-vod-chat-resizing');
    nativeHandle?.classList.remove('zenx-vod-chat-native-resize-hidden');
    document.body.classList.remove('zenx-vod-chat-resizing');
    if (previousWidth) parent.style.setProperty('--chat-width', previousWidth, previousWidthPriority);
    else parent.style.removeProperty('--chat-width');
  };

  const clear = (): void => {
    if (!mountedChat) return;
    restoreChat(mountedChat);
    mountedChat = null;
    root.render(null);
    host.remove();
  };

  const saveDefaultWidth = (width: number): void => {
    const normalizedWidth = clampVodChatWidth(width);
    defaultWidth = normalizedWidth;
    customWidth = normalizedWidth;
    mountedChat?.parent.style.setProperty('--chat-width', `${normalizedWidth}px`);
    void setModuleSetting(VodChatDefaultWidthSettingId, String(normalizedWidth));
    void setModuleSetting(VodChatWidthSettingId, String(normalizedWidth));
  };

  const handleNativeWidth = (event: MouseEvent): void => {
    const width = readNativeWidth(event.target);
    if (width !== null) saveDefaultWidth(width);
  };

  const render = (): void => {
    if (!mountedChat || !resizeEnabled) {
      root.render(null);
      host.remove();
      return;
    }

    const width = getEffectiveWidth(mountedChat.chat);
    if (host.parentElement !== mountedChat.parent) mountedChat.parent.prepend(host);
    root.render(<VodChatResizeHandle chat={mountedChat.chat} width={width} onWidthCommit={saveDefaultWidth} />);
  };

  const applyWidth = (): void => {
    if (!mountedChat) return;
    mountedChat.parent.style.setProperty('--chat-width', `${getEffectiveWidth(mountedChat.chat)}px`);
    render();
  };

  const synchronize = (): void => {
    animationFrame = 0;
    const resizableChat = findResizableChat();

    if (!resizableChat) {
      clear();
      return;
    }

    const { chat, nativeHandle, parent } = resizableChat;
    if (mountedChat?.chat === chat && mountedChat.parent === parent && mountedChat.nativeHandle === nativeHandle)
      return;

    clear();
    mountedChat = {
      chat,
      nativeHandle,
      parent,
      previousWidth: parent.style.getPropertyValue('--chat-width'),
      previousWidthPriority: parent.style.getPropertyPriority('--chat-width'),
    };
    nativeHandle?.classList.add('zenx-vod-chat-native-resize-hidden');
    applyWidth();
  };

  const schedule = (): void => {
    if (!animationFrame) animationFrame = window.requestAnimationFrame(synchronize);
  };

  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('click', handleNativeWidth);
  window.addEventListener('popstate', schedule);
  const unsubscribeDefaultWidth = subscribeModuleSetting(VodChatDefaultWidthSettingId, (value): void => {
    const nextWidth = readStoredWidth(value);
    if (nextWidth === null) return;
    defaultWidth = nextWidth;
    applyWidth();
  });
  const unsubscribeCustomWidth = subscribeModuleSetting(VodChatWidthSettingId, (value): void => {
    customWidth = readStoredWidth(value);
    if (customWidth === null && defaultWidth !== null) {
      customWidth = defaultWidth;
      void setModuleSetting(VodChatWidthSettingId, String(customWidth));
    }
    applyWidth();
  });
  synchronize();

  return (): void => {
    observer.disconnect();
    document.removeEventListener('click', handleNativeWidth);
    window.removeEventListener('popstate', schedule);
    unsubscribeDefaultWidth();
    unsubscribeCustomWidth();
    if (animationFrame) window.cancelAnimationFrame(animationFrame);
    clear();
    root.unmount();
  };
}
