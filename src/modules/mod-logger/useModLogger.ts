import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getChatHostFiber } from '~/common/chat/chatHost';
import { useChatContext } from '~/app/chat/ChatContext';
import { useLoadedEmotes } from '~/composables/useEmotes';
import { getModerationLogCollections, type ModerationLogTab } from '~/modules/mod-logger/modLogEntries';
import { findReactComponent, findReactFiberParent, watchReactHost } from '~/composables/UseReactHook';
import type { ChatFeedItem } from '~/types/events';

const emptyItems: ChatFeedItem[] = [];
const getEmptyItems = (): ChatFeedItem[] => emptyItems;
const skipSubscription = (): (() => void) => () => undefined;
export interface ModLogPosition {
  bottom: number;
  left: number;
  width: number;
}

function getModLogPosition(button: HTMLElement | null): ModLogPosition | null {
  if (!button?.isConnected) return null;
  const footer = findReactFiberParent<Record<string, unknown>>(
    button,
    (fiber) => fiber.memoizedProps?.id === 'chatroom-footer',
    32,
  );
  const input =
    footer &&
    findReactComponent<Record<string, unknown>>((fiber) => fiber.memoizedProps?.id === 'chat-input-wrapper', footer);
  const footerElement = footer?.stateNode instanceof HTMLElement ? footer.stateNode : button.parentElement;
  const inputElement = input?.stateNode instanceof HTMLElement ? input.stateNode : null;
  if (!footerElement) return null;
  const inputBounds = (inputElement ?? button).getBoundingClientRect();
  const chatBounds = footerElement.getBoundingClientRect();
  return {
    bottom: window.innerHeight - inputBounds.top,
    left: chatBounds.left,
    width: chatBounds.width,
  };
}

export function useModLogger() {
  const emotes = useLoadedEmotes();
  const [buttonMount, setButtonMount] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ModerationLogTab>('deleted');
  const [position, setPosition] = useState<ModLogPosition | null>(null);
  const { timeline, host } = useChatContext();
  const items = useSyncExternalStore(
    open ? timeline.subscribe : skipSubscription,
    open ? timeline.getItems : getEmptyItems,
    getEmptyItems,
  );
  const logs = useMemo(() => getModerationLogCollections(items), [items]);
  const close = useCallback((): void => setOpen(false), []);

  useEffect(
    () =>
      watchReactHost(
        (props, fiber) =>
          props.id === 'send-message-button' &&
          fiber.stateNode instanceof Node &&
          (getChatHostFiber(host)?.stateNode as HTMLElement | null)?.contains(fiber.stateNode) === true,
        (button) => {
          setButtonMount(button);
          setPosition(getModLogPosition(button));
          return (): void => setButtonMount((current) => (current === button ? null : current));
        },
      ),
    [host],
  );

  useEffect(() => {
    if (!open) return;
    const updatePosition = (): void => setPosition(getModLogPosition(buttonMount));
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    const closeOutside = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target?.closest('.zenx-mod-logs-container, .zenx-mod-logs-button')) close();
    };

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOutside);
    return (): void => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOutside);
    };
  }, [buttonMount, close, open]);

  const toggle = (): void => {
    if (open) {
      close();
      return;
    }
    setPosition(getModLogPosition(buttonMount));
    setOpen(true);
  };

  return { emotes, buttonMount, open, activeTab, position, logs, close, toggle, setActiveTab };
}
