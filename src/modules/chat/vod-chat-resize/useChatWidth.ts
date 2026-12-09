import { useEffect, useState } from 'react';
import { watchReactHost, findFiberParent, findReactComponent } from '~/composables/UseReactHook';
import { getKickRoute } from '~/common/kickRoute';
import { readModuleSetting, setModuleSetting, subscribeModuleSetting } from '~/db/moduleSettings';
import {
  clampVodChatWidth,
  getInitialChatWidth,
  parseVodChatWidth,
  VodChatDefaultWidthSettingId,
  VodChatWidthSettingId,
} from '~/modules/chat/vod-chat-resize/vodChatResize';
interface MountedChat {
  chat: HTMLElement;
  parent: HTMLElement;
  previousWidth: string;
  previousWidthPriority: string;
}

function readStoredWidth(value: unknown): number | null {
  return typeof value === 'string' && value.trim() ? parseVodChatWidth(value) : null;
}

function readKickWidth(chat: HTMLElement): number {
  const kickWidth = getComputedStyle(document.documentElement).getPropertyValue('--chat-width');
  return getInitialChatWidth(kickWidth, chat.getBoundingClientRect().width);
}

export function useChatWidth(resizeEnabled: boolean) {
  const [handle, setHandle] = useState<{
    chat: HTMLElement;
    width: number;
    onWidthCommit: (width: number) => void;
  } | null>(null);
  useEffect(() => {
    let mountedChat: MountedChat | null = null;
    let defaultWidth = readStoredWidth(readModuleSetting(VodChatDefaultWidthSettingId));
    let customWidth = readStoredWidth(readModuleSetting(VodChatWidthSettingId));

    if (defaultWidth === null && customWidth !== null) {
      defaultWidth = customWidth;
      setModuleSetting(VodChatDefaultWidthSettingId, String(defaultWidth));
    }

    const getEffectiveWidth = (chat: HTMLElement): number => {
      if (defaultWidth === null) {
        defaultWidth = readKickWidth(chat);
        setModuleSetting(VodChatDefaultWidthSettingId, String(defaultWidth));
      }

      if (customWidth === null) {
        customWidth = defaultWidth;
        setModuleSetting(VodChatWidthSettingId, String(customWidth));
      }

      return customWidth;
    };

    const restoreChat = (mounted: MountedChat): void => {
      const { chat, parent, previousWidth, previousWidthPriority } = mounted;
      chat.classList.remove('zenx-vod-resizing');
      document.body.classList.remove('zenx-vod-resizing');
      if (previousWidth) parent.style.setProperty('--chat-width', previousWidth, previousWidthPriority);
      else parent.style.removeProperty('--chat-width');
    };

    const clear = (): void => {
      if (!mountedChat) return;
      restoreChat(mountedChat);
      mountedChat = null;
      setHandle(null);
    };

    const saveDefaultWidth = (width: number): void => {
      const normalizedWidth = clampVodChatWidth(width);
      defaultWidth = normalizedWidth;
      customWidth = normalizedWidth;
      mountedChat?.parent.style.setProperty('--chat-width', `${normalizedWidth}px`);
      setModuleSetting(VodChatDefaultWidthSettingId, String(normalizedWidth));
      setModuleSetting(VodChatWidthSettingId, String(normalizedWidth));
    };

    const render = (): void => {
      if (!mountedChat || !resizeEnabled) {
        setHandle(null);
        return;
      }

      const width = getEffectiveWidth(mountedChat.chat);
      setHandle({ chat: mountedChat.chat, width, onWidthCommit: saveDefaultWidth });
    };

    const applyWidth = (): void => {
      if (!mountedChat) return;
      mountedChat.parent.style.setProperty('--chat-width', `${getEffectiveWidth(mountedChat.chat)}px`);
      render();
    };

    const isChannelOrVod = (): boolean => {
      const route = getKickRoute(window.location.pathname, window.location.search, window.location.hostname);
      return route.kind === 'channel' || route.kind === 'vod';
    };

    const stopChat = watchReactHost(
      (props) => props.id === 'channel-chatroom' && isChannelOrVod(),
      (chat) => {
        const parent = chat.parentElement;
        if (!parent) return (): void => undefined;
        mountedChat = {
          chat,
          parent,
          previousWidth: parent.style.getPropertyValue('--chat-width'),
          previousWidthPriority: parent.style.getPropertyPriority('--chat-width'),
        };
        applyWidth();
        return clear;
      },
      { id: 'channel-chatroom', enabled: isChannelOrVod },
    );
    const stopHandle = watchReactHost(
      (props, fiber) =>
        props['aria-label'] === 'Resize chatroom' &&
        Boolean(
          findFiberParent<{ fullWidth?: boolean }>(
            fiber.return,
            (parent) =>
              typeof parent.memoizedProps?.fullWidth === 'boolean' &&
              Boolean(
                findReactComponent<{ id?: string }>((child) => child.memoizedProps?.id === 'channel-chatroom', parent),
              ),
          ),
        ),
      (handle) => {
        const display = handle.style.getPropertyValue('display');
        const priority = handle.style.getPropertyPriority('display');
        handle.style.setProperty('display', 'none', 'important');
        return (): void => {
          if (handle.style.getPropertyValue('display') !== 'none') return;
          if (display) handle.style.setProperty('display', display, priority);
          else handle.style.removeProperty('display');
        };
      },
      { prop: 'aria-label', enabled: isChannelOrVod },
    );
    const stopWidths = watchReactHost(
      (props, fiber) =>
        props.role === 'radio' &&
        Boolean(
          findFiberParent<Record<string, unknown>>(
            fiber,
            (parent) => parent.memoizedProps?.['aria-label'] === 'Chat window width',
          ),
        ),
      (button, fiber) => {
        const click = (): void => {
          const width = Number((fiber.memoizedProps as { value?: unknown } | null)?.value);
          if (Number.isFinite(width)) saveDefaultWidth(width);
        };
        button.addEventListener('click', click);
        return (): void => button.removeEventListener('click', click);
      },
      { prop: 'role', enabled: isChannelOrVod },
    );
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
        setModuleSetting(VodChatWidthSettingId, String(customWidth));
      }
      applyWidth();
    });

    return (): void => {
      stopChat();
      stopHandle();
      stopWidths();
      unsubscribeDefaultWidth();
      unsubscribeCustomWidth();
    };
  }, [resizeEnabled]);
  return handle;
}
