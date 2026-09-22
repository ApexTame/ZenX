import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ModerationLogsIcon from '~/assets/Icons/ChatIcons/ModerationLogsIcon';
import type { ChatFeedItem } from '~/types/events';
import { useChatFeature } from '~/composables/useChatFeature';
import { useLoadedEmotes } from '~/composables/useEmotes';
import { getModerationLogCollections, type ModerationLogTab } from '~/modules/mod-logger/modLogEntries';
import { Tooltip } from '~/app/settings/components/Tooltip';
import { ModLogPanel } from '~/modules/mod-logger/ModLogPanel';
import { getModLoggerButtonMount } from '~/modules/mod-logger/modLoggerDom';

interface ModLoggerProps {
  items: ChatFeedItem[];
}

interface PanelPosition {
  bottom: number;
  left: number;
  width: number;
}

function getPanelPosition(): PanelPosition | null {
  const input = document.querySelector<HTMLElement>('#chat-input-wrapper');
  if (!input) return null;
  const chat = input.closest<HTMLElement>('#channel-chatroom');
  const inputBounds = input.getBoundingClientRect();
  const chatBounds = chat?.getBoundingClientRect() ?? inputBounds;
  return {
    bottom: window.innerHeight - inputBounds.top,
    left: chatBounds.left,
    width: chatBounds.width,
  };
}

function ActiveModLogger({ items }: ModLoggerProps): React.JSX.Element {
  const emotes = useLoadedEmotes();
  const [buttonMount, setButtonMount] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ModerationLogTab>('deleted');
  const [position, setPosition] = useState<PanelPosition | null>(null);
  const logs = useMemo(() => getModerationLogCollections(items), [items]);
  const close = useCallback((): void => setOpen(false), []);

  useEffect(() => {
    let currentMount: HTMLElement | null = null;
    const synchronize = (): void => {
      const nextMount = getModLoggerButtonMount();
      if (nextMount === currentMount) return;
      currentMount = nextMount;
      setButtonMount(nextMount);
      setPosition(getPanelPosition());
    };

    synchronize();
    const observer = new MutationObserver(synchronize);
    observer.observe(document.body, { childList: true, subtree: true });
    return (): void => {
      observer.disconnect();
      currentMount?.remove();
      setButtonMount(null);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const updatePosition = (): void => setPosition(getPanelPosition());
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
  }, [close, open]);

  const toggle = (): void => {
    if (open) {
      close();
      return;
    }
    setPosition(getPanelPosition());
    setOpen(true);
  };

  return (
    <>
      {buttonMount &&
        createPortal(
          <Tooltip content="Moderation logger">
            <button
              className={`zenx-mod-logs-button${open ? ' active' : ''}`}
              aria-label={open ? 'Close moderation logger' : 'Open moderation logger'}
              aria-expanded={open}
              onClick={toggle}
            >
              <ModerationLogsIcon />
            </button>
          </Tooltip>,
          buttonMount,
        )}
      {position &&
        createPortal(
          <ModLogPanel
            activeTab={activeTab}
            emotes={emotes}
            logs={logs}
            open={open}
            position={position}
            onClose={close}
            onTabChange={setActiveTab}
          />,
          document.body,
        )}
    </>
  );
}

export function ModLogger({ items }: ModLoggerProps): React.JSX.Element | null {
  const enabled = useChatFeature('moderationLogs');
  if (!enabled) return null;
  return <ActiveModLogger items={items} />;
}
