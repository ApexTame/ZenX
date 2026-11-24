import { createPortal } from 'react-dom';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { ComponentPortal } from '~/modules/mountComponent';
import { Tooltip } from '~/UI/Tooltip';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import { useChatSearch } from '~/modules/chat/chat-search/useChatSearch';
import ChatSearchPanel from '~/modules/chat/chat-search/components/ChatSearchPanel';

function ActiveChatSearch(): React.JSX.Element {
  const { store, anchor, open, closing, isReplay, pageDocument, close, toggle } = useChatSearch();
  return (
    <>
      {anchor?.parentElement && (
        <ComponentPortal target={anchor.parentElement} before={anchor}>
          <Tooltip content="Search chat" offset={16}>
            <button
              className="zenx-chat-search-button"
              data-replay={isReplay || undefined}
              aria-label="Search chat"
              aria-expanded={open}
              onClick={toggle}
            >
              <SearchIcon />
            </button>
          </Tooltip>
        </ComponentPortal>
      )}
      {(open || closing) &&
        createPortal(<ChatSearchPanel store={store} closing={closing} onClose={close} />, pageDocument.body)}
    </>
  );
}

export function ChatSearch(): React.JSX.Element | null {
  const enabled = useToggleSetting('chat-search');
  return enabled ? <ActiveChatSearch /> : null;
}
