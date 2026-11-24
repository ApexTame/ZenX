import { useState } from 'react';
import { useDraggable } from '~/composables/useDraggable';
import type { SearchResults } from '~/modules/chat/chat-search/chatSearchIndex';
import type { ChatSearchStore } from '~/modules/chat/chat-search/chatSearchStore';
import { ChatSearchControls } from '~/modules/chat/chat-search/components/ChatSearchControls';
import { ChatSearchHeader } from '~/modules/chat/chat-search/components/ChatSearchHeader';
import { ChatSearchLoading } from '~/modules/chat/chat-search/components/ChatSearchLoading';
import { ChatSearchResults } from '~/modules/chat/chat-search/components/ChatSearchResults';
import { ChatSearchSidebar } from '~/modules/chat/chat-search/components/ChatSearchSidebar';
import { ChatSearchStats } from '~/modules/chat/chat-search/components/ChatSearchStats';
import { ChatSearchUsers } from '~/modules/chat/chat-search/components/ChatSearchUsers';
import { ChatSearchCopyNotice, ChatSearchFooter } from '~/modules/chat/chat-search/components/ChatSearchStatus';
import { useChatSearchPanel } from '~/modules/chat/chat-search/useChatSearchPanel';

interface ChatSearchPanelProps {
  store: ChatSearchStore;
  closing: boolean;
  onClose: () => void;
}

function getEmptyText(results: SearchResults, isVod: boolean): string | null {
  if (results.total || results.error) return null;
  if (results.indexed) return 'No matching messages.';
  return isVod ? 'No messages loaded in this range.' : 'Waiting for chat messages…';
}

export default function ChatSearchPanel({ store, closing, onClose }: ChatSearchPanelProps): React.JSX.Element {
  const search = useChatSearchPanel(store);
  const [transparent, setTransparent] = useState(false);
  const { element, style, startDragging } = useDraggable({
    initialPosition: { x: Math.max(8, (window.innerWidth - 780) / 2), y: Math.max(8, (window.innerHeight - 560) / 2) },
    viewportPadding: 8,
    closeOnOutside: false,
    onClose,
  });
  const { snapshot, query, range } = search;
  const { results } = snapshot;
  const canExport = search.ready && results.total > 0 && !results.error;
  const emptyText = getEmptyText(results, search.isVod);
  const resultsKey = JSON.stringify([query.text, query.username, query.newestFirst, range.from, range.to]);
  const toggleTransparency = (): void => setTransparent((current) => !current);

  return (
    <div
      ref={element}
      style={style}
      className="zenx-chat-search-window"
      data-transparent={transparent || undefined}
      data-closing={closing || undefined}
    >
      <ChatSearchHeader
        transparent={transparent}
        onDrag={startDragging}
        onToggleTransparency={toggleTransparency}
        onClose={onClose}
      />
      <div className="zenx-chat-search-layout">
        <ChatSearchSidebar tab={search.tab} canExport={canExport} onTabChange={search.setTab} onExport={store.export} />
        <div className="zenx-chat-search-main">
          {search.tab === 'users' ? (
            <ChatSearchUsers channel={search.channel} onCopy={search.copy} onSeek={search.seek} />
          ) : (
            <>
              <ChatSearchControls query={query} vod={search.vod} onChange={search.changeQuery} />
              {!range.valid && <span className="zenx-chat-search-time-hint">Loading VOD timestamps…</span>}
              {results.error && <div className="zenx-chat-search-error">{results.error}</div>}
              {!search.ready ? (
                <ChatSearchLoading
                  progress={snapshot.progress}
                  indexed={results.indexed}
                  error={snapshot.error ?? results.error}
                />
              ) : search.tab === 'search' ? (
                <ChatSearchResults
                  key={resultsKey}
                  total={results.total}
                  start={results.start}
                  messages={search.messages}
                  context={search.context}
                  selectedId={query.contextId}
                  emotes={search.emotes}
                  emptyText={emptyText}
                  onWindow={store.setWindow}
                  onContext={search.selectContext}
                  onSeek={search.seek}
                  onCopy={search.copy}
                />
              ) : (
                <div className="zenx-chat-search-scroll">
                  <ChatSearchStats results={results} emotes={search.emotes} onSelect={search.filterStat} />
                </div>
              )}
            </>
          )}
          <ChatSearchFooter
            channel={search.channel}
            isVod={search.isVod}
            wholeVod={search.wholeVod}
            snapshot={snapshot}
            onRetry={search.retry}
          />
        </div>
      </div>
      <ChatSearchCopyNotice notice={search.copyNotice} pageDocument={search.pageDocument} />
    </div>
  );
}
