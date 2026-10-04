import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import { ChatSearchContext, ChatSearchMessage } from '~/modules/chat-search/components/ChatSearchMessage';
import type { SearchMessage } from '~/modules/chat-search/useChatSearchPanel';
import { useSearchScroll } from '~/modules/chat-search/useSearchScroll';
import { useSearchContext } from '~/modules/chat-search/useSearchContext';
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

interface ChatSearchResultProps extends Pick<ChatSearchResultsProps, 'emotes' | 'onContext' | 'onSeek' | 'onCopy'> {
  entry: SearchMessage;
  selected: boolean;
  context: SearchMessage[] | null;
}

function ChatSearchResult({
  entry,
  selected,
  context,
  emotes,
  onContext,
  onSeek,
  onCopy,
}: ChatSearchResultProps): React.JSX.Element {
  const { messages, closing } = useSearchContext(context);

  return (
    <div>
      <ChatSearchMessage
        entry={entry}
        emotes={emotes}
        selected={selected}
        onSeek={onSeek}
        onCopy={onCopy}
        onContext={onContext}
      />
      {messages && (
        <ChatSearchContext
          messages={messages}
          selectedId={entry.message.id}
          closing={closing}
          emotes={emotes}
          onClose={() => onContext(null)}
          onSeek={onSeek}
          onCopy={onCopy}
        />
      )}
    </div>
  );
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
          <ChatSearchResult
            key={entry.message.id}
            entry={entry}
            selected={entry.message.id === selectedId}
            context={selectedId === entry.message.id && hasContext ? context : null}
            emotes={emotes}
            onContext={onContext}
            onSeek={onSeek}
            onCopy={onCopy}
          />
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
