import { useEffect, useState } from 'react';
import {
  createActiveElementTracker,
  watchReactHost,
  findFiberParent,
  findReactComponent,
} from '~/composables/UseReactHook';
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
        defaultWidth = customWidth ?? readKickWidth(chat);
        setModuleSetting(VodChatDefaultWidthSettingId, String(defaultWidth));
      }

      if (customWidth === null) {
        customWidth = defaultWidth;
        setModuleSetting(VodChatWidthSettingId, String(customWidth));
      }

      return customWidth;
    };

    const restoreWidth = (mounted: MountedChat): void => {
      const { parent, previousWidth, previousWidthPriority } = mounted;
      if (previousWidth) parent.style.setProperty('--chat-width', previousWidth, previousWidthPriority);
      else parent.style.removeProperty('--chat-width');
    };

    const saveDefaultWidth = (width: number): void => {
      const normalizedWidth = clampVodChatWidth(width);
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

    const chats = createActiveElementTracker<HTMLElement>((chat) => {
      if (mountedChat) {
        mountedChat.chat.classList.remove('zenx-vod-resizing');
        document.body.classList.remove('zenx-vod-resizing');
        restoreWidth(mountedChat);
      }
      const parent = chat?.parentElement;
      if (!chat || !parent) {
        mountedChat = null;
        setHandle(null);
        return;
      }
      mountedChat = {
        chat,
        parent,
        previousWidth: parent.style.getPropertyValue('--chat-width'),
        previousWidthPriority: parent.style.getPropertyPriority('--chat-width'),
      };
      applyWidth();
    });
    const owners = new WeakMap<HTMLElement, () => void>();
    const stopChat = watchReactHost(
      (props) => props.id === 'channel-chatroom' && isChannelOrVod(),
      (chat) => {
        // A replacement fiber can claim the same element before the old fiber unhooks.
        const detach = chats.attach(chat);
        owners.set(chat, detach);
        return (): void => {
          if (owners.get(chat) !== detach) return;
          owners.delete(chat);
          detach();
        };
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
    const syncWidths = (): void => {
      // A backup replaces both keys before either notification. Measure without our override.
      const nextDefault = readStoredWidth(readModuleSetting(VodChatDefaultWidthSettingId));
      const nextCustom = readStoredWidth(readModuleSetting(VodChatWidthSettingId));
      if (nextDefault === defaultWidth && nextCustom === customWidth) return;
      defaultWidth = nextDefault;
      customWidth = nextCustom;
      if (mountedChat && defaultWidth === null && customWidth === null) restoreWidth(mountedChat);
      applyWidth();
    };
    const unsubscribeDefaultWidth = subscribeModuleSetting(VodChatDefaultWidthSettingId, syncWidths);
    const unsubscribeCustomWidth = subscribeModuleSetting(VodChatWidthSettingId, syncWidths);

    return (): void => {
      chats.dispose();
      stopChat();
      stopHandle();
      stopWidths();
      unsubscribeDefaultWidth();
      unsubscribeCustomWidth();
    };
  }, [resizeEnabled]);
  return handle;
}
