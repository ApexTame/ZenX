import { ChatSearchTimeRange } from '~/modules/chat/chat-search/components/ChatSearchTimeRange';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import type { SearchQuery } from '~/modules/chat/chat-search/chatSearchIndex';
import type { ChatSearchPanelState } from '~/modules/chat/chat-search/useChatSearchPanel';

interface ChatSearchControlsProps {
  query: SearchQuery;
  vod: ChatSearchPanelState['vod'];
  onChange: (patch: Partial<SearchQuery>) => void;
}

const resultOrderOptions: SelectOption<'newest' | 'oldest'>[] = [
  { label: 'Oldest first', value: 'oldest' },
  { label: 'Newest first', value: 'newest' },
];

export function ChatSearchControls({ query, vod, onChange }: ChatSearchControlsProps): React.JSX.Element {
  return (
    <div className="zenx-chat-search-controls">
      <div className="zenx-chat-search-query">
        <SearchIcon />
        <input
          autoFocus
          aria-label="Search messages"
          placeholder="Search messages or emotes…"
          maxLength={512}
          value={query.text}
          onChange={(event) => onChange({ text: event.target.value })}
        />
        {query.text ? (
          <button aria-label="Clear" onClick={() => onChange({ text: '' })}>
            <CloseIcon />
          </button>
        ) : null}
      </div>
      <div className="zenx-chat-search-filters">
        <input
          aria-label="Search username"
          placeholder="Username"
          value={query.username}
          maxLength={100}
          onChange={(event) => onChange({ username: event.target.value })}
        />
        <SelectBox
          ariaLabel="Result order"
          value={query.newestFirst ? 'newest' : 'oldest'}
          options={resultOrderOptions}
          onChange={(value) => onChange({ newestFirst: value === 'newest' })}
        />
      </div>
      {vod ? <ChatSearchTimeRange range={vod} /> : null}
    </div>
  );
}
