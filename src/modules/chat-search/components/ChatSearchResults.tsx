import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import { ChatSearchContext, ChatSearchMessage } from '~/modules/chat-search/components/ChatSearchMessage';
import type { SearchMessage } from '~/modules/chat-search/useChatSearchPanel';
import { useSearchScroll } from '~/modules/chat-search/useSearchScroll';
import type { ChatMessage } from '~/types/chat';
import type { EmoteMap } from '~/types/emotes';

interface ChatSearchResultsProps {
  total: number;
  start: number;
  messages: SearchMessage[];
  context: SearchMessage[];
  selectedId: string | null;
  emotes: EmoteMap;
  emptyText: string | null;
  onWindow: (start: number, count: number) => void;
  onContext: (id: string | null) => void;
  onSeek: (seconds: number) => void;
  onCopy: (message: ChatMessage, x: number, y: number) => void;
}

export function ChatSearchResults({
  total,
  start,
  messages,
  context,
  selectedId,
  emotes,
  emptyText,
  onWindow,
  onContext,
  onSeek,
  onCopy,
}: ChatSearchResultsProps): React.JSX.Element {
  const { scroller, rows, onScroll, top, bottom } = useSearchScroll(total, start, messages, onWindow);
  const hasContext = context.some((entry) => entry.message.id === selectedId);

  return (
    <div className="zenx-chat-search-scroll" ref={scroller} onScroll={onScroll}>
      <div style={{ height: top }} />
      <div ref={rows}>
        {messages.map((entry) => (
          <div key={entry.message.id}>
            <ChatSearchMessage
              entry={entry}
              emotes={emotes}
              selected={entry.message.id === selectedId}
              onSeek={onSeek}
              onCopy={onCopy}
              onContext={onContext}
            />
            {selectedId === entry.message.id && hasContext && (
              <ChatSearchContext
                messages={context}
                selectedId={selectedId}
                emotes={emotes}
                onClose={() => onContext(null)}
                onSeek={onSeek}
                onCopy={onCopy}
              />
            )}
          </div>
        ))}
      </div>
      <div style={{ height: bottom }} />
      {emptyText && (
        <div className="zenx-chat-search-empty">
          <SearchIcon />
          <span>{emptyText}</span>
          <span>Search a phrase, an exact username, or an emote name.</span>
        </div>
      )}
    </div>
  );
}
