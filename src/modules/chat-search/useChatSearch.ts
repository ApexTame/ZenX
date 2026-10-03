import { useCallback, useEffect, useState } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { getChatHostFiber } from '~/common/chat/chatHost';
import { watchReactHost } from '~/composables/UseReactHook';
import { createChatSearchStore } from '~/modules/chat-search/chatSearchStore';

export function useChatSearch() {
  const { timeline, host, settings, isVod } = useChatContext();
  const [store] = useState(createChatSearchStore);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (!closing) return;
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160;
    const timer = window.setTimeout(() => setClosing(false), delay);
    return (): void => window.clearTimeout(timer);
  }, [closing]);

  const close = useCallback((): void => {
    setOpen(false);
    setClosing(true);
  }, []);

  useEffect(() => store.start(timeline), [store, timeline]);
  useEffect(() => store.setEmotes([...settings.emotes.keys()]), [settings.emotes, store]);
  useEffect(
    () =>
      watchReactHost(
        (props, fiber) =>
          (props['aria-label'] === 'Show active chatters' || props.children === 'Chat Replay') &&
          fiber.stateNode instanceof Node &&
          (getChatHostFiber(host)?.stateNode as HTMLElement | null)?.contains(fiber.stateNode) === true,
        (element) => {
          setAnchor(element);
          return (): void => setAnchor((current) => (current === element ? null : current));
        },
      ),
    [host],
  );

  return {
    store,
    anchor,
    open,
    closing,
    isVod,
    pageDocument: host.ownerDocument,
    close,
    toggle: (): void => {
      if (open) close();
      else {
        setClosing(false);
        setOpen(true);
      }
    },
  };
}
