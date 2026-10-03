import { lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useChatFeature } from '~/composables/useChatFeature';
import { ComponentPortal } from '~/modules/mountComponent';
import { Tooltip } from '~/app/settings/components/Tooltip';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import { useChatSearch } from '~/modules/chat-search/useChatSearch';

const ChatSearchPanel = lazy(() => import('~/modules/chat-search/components/ChatSearchPanel'));

function ActiveChatSearch(): React.JSX.Element {
  const { store, anchor, open, closing, isVod, pageDocument, close, toggle } = useChatSearch();
  return (
    <>
      {anchor?.parentElement && (
        <ComponentPortal target={anchor.parentElement} before={anchor}>
          <Tooltip content="Search chat" offset={16}>
            <button
              className={`zenx-chat-search-button${isVod ? ' replay' : ''}`}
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
        createPortal(
          <Suspense fallback={null}>
            <ChatSearchPanel store={store} closing={closing} onClose={close} />
          </Suspense>,
          pageDocument.body,
        )}
    </>
  );
}

export function ChatSearch(): React.JSX.Element | null {
  const enabled = useChatFeature('chatSearch');
  return enabled ? <ActiveChatSearch /> : null;
}
