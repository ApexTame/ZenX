import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useChatContext } from '~/app/chat/ChatContext';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import { getChatHostFiber } from '~/common/chat/chatHost';
import { matchesKeyboardShortcut } from '~/common/shortcut';
import { useModuleSetting, useToggleSetting } from '~/composables/useModuleSetting';
import { watchReactHost } from '~/composables/UseReactHook';
import ChatSearchPanel from '~/modules/chat/chat-search/components/ChatSearchPanel';
import { createChatSearchSession } from '~/modules/chat/chat-search/core/searchSession';
import { ComponentPortal } from '~/modules/mountComponent';
import { Tooltip } from '~/UI/Tooltip';

export const chatSearchShortcutSettingId = 'chat-search-shortcut';

function ActiveChatSearch(): React.JSX.Element {
  const { timeline, host, settings } = useChatContext();
  const shortcutSetting = useModuleSetting(chatSearchShortcutSettingId);
  const shortcut = typeof shortcutSetting === 'string' ? shortcutSetting : '';
  const [session] = useState(createChatSearchSession);
  const [anchor, setAnchor] = useState<{ element: HTMLElement; replay: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);

  const close = useCallback((): void => {
    setOpen(false);
    setClosing(true);
  }, []);

  const toggle = useCallback((): void => {
    if (open) {
      close();
      return;
    }
    setClosing(false);
    setOpen(true);
  }, [close, open]);

  useEffect(() => {
    if (!shortcut.trim()) return;
    const doc = host.ownerDocument;
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (!matchesKeyboardShortcut(event, shortcut)) return;
      event.preventDefault();
      event.stopPropagation();
      toggle();
    };
    doc.addEventListener('keydown', handleKeyDown, true);
    return (): void => doc.removeEventListener('keydown', handleKeyDown, true);
  }, [host, shortcut, toggle]);

  useEffect(() => {
    if (!closing) return;
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160;
    const timer = window.setTimeout(() => setClosing(false), delay);
    return (): void => window.clearTimeout(timer);
  }, [closing]);

  useEffect(() => session.attach(timeline), [session, timeline]);

  useEffect(() => {
    session.setActive(open);
    return (): void => session.setActive(false);
  }, [open, session]);

  useEffect(() => {
    if (!open) return;
    session.setEmotes([...settings.emotes.keys()]);
  }, [open, session, settings.emotes]);

  useEffect(
    () =>
      watchReactHost(
        (props, fiber) =>
          (props['aria-label'] === 'Show active chatters' || props.children === 'Chat Replay') &&
          fiber.stateNode instanceof Node &&
          (getChatHostFiber(host)?.stateNode as HTMLElement | null)?.contains(fiber.stateNode) === true,
        (element) => {
          setAnchor({ element, replay: element.textContent === 'Chat Replay' });
          return (): void => setAnchor((current) => (current?.element === element ? null : current));
        },
        { document: host.ownerDocument, enabled: () => host.isConnected },
      ),
    [host],
  );

  return (
    <>
      {anchor?.element.parentElement && (
        <ComponentPortal target={anchor.element.parentElement} before={anchor.element}>
          <Tooltip content="Stream Search" offset={16}>
            <button
              type="button"
              className="zenx-search-button"
              data-replay={anchor.replay || undefined}
              aria-label="Stream Search"
              aria-expanded={open}
              onClick={toggle}
            >
              <SearchIcon aria-hidden="true" />
            </button>
          </Tooltip>
        </ComponentPortal>
      )}
      {(open || closing) &&
        createPortal(<ChatSearchPanel session={session} closing={closing} onClose={close} />, host.ownerDocument.body)}
    </>
  );
}

export function ChatSearch(): React.JSX.Element | null {
  const enabled = useToggleSetting('chat-search');
  return enabled ? <ActiveChatSearch /> : null;
}
