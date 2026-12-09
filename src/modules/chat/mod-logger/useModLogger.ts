import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { getChatHostFiber } from '~/common/chat/chatHost';
import { watchReactHost } from '~/composables/UseReactHook';
import { useLoadedEmotes } from '~/composables/useEmotes';
import { filterModerationLogs } from '~/modules/chat/mod-logger/modLogEntries';
import type { ModerationLogTab } from '~/modules/chat/mod-logger/modLogEntries';
import { createModerationLogStore } from '~/modules/chat/mod-logger/modLogStore';

interface ModLogMount {
  footer: HTMLElement;
  target: HTMLElement;
  before: Element;
}

export function useModLogger() {
  const { timeline, host } = useChatContext();
  const [store] = useState(createModerationLogStore);
  const entries = useSyncExternalStore(store.subscribe, store.getEntries, store.getEntries);
  const emotes = useLoadedEmotes();
  const [mount, setMount] = useState<ModLogMount | null>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<ModerationLogTab>('all');
  const [query, setQuery] = useState('');
  const trigger = useRef<HTMLButtonElement | null>(null);
  const results = useMemo(() => filterModerationLogs(entries, tab, query), [entries, tab, query]);
  const counts = useMemo(
    () => ({
      all: entries.length,
      deleted: filterModerationLogs(entries, 'deleted', '').length,
      sanctions: filterModerationLogs(entries, 'sanctions', '').length,
    }),
    [entries],
  );

  useEffect(() => store.start(timeline), [store, timeline]);
  useEffect(
    () =>
      watchReactHost(
        (props, fiber) =>
          props.id === 'chatroom-footer' &&
          fiber.stateNode instanceof Node &&
          (getChatHostFiber(host)?.stateNode as HTMLElement | null)?.contains(fiber.stateNode) === true,
        (footer) => {
          const target = footer.parentElement;
          const before = footer.previousElementSibling;
          if (!target || !before) return (): void => {};
          setMount({ footer, target, before });
          return (): void => setMount((current) => (current?.footer === footer ? null : current));
        },
        { document: host.ownerDocument, id: 'chatroom-footer' },
      ),
    [host],
  );

  const close = useCallback((): void => {
    setOpen(false);
    if (trigger.current?.isConnected) trigger.current.focus();
  }, []);
  const selectTab = (next: ModerationLogTab, button: HTMLButtonElement): void => {
    trigger.current = button;
    setTab(next);
    setOpen(!open || next !== tab);
  };

  return {
    mount,
    open,
    tab,
    query,
    counts,
    results,
    emotes,
    total: entries.length,
    close,
    selectTab,
    setQuery,
    clear: store.clear,
  };
}
