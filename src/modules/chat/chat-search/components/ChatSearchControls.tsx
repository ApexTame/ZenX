import { useState } from 'react';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import { ChatSearchTimeRange } from '~/modules/chat/chat-search/components/ChatSearchTimeRange';
import type { SearchQuery } from '~/modules/chat/chat-search/core/searchTypes';
import type { SearchPanelState } from '~/modules/chat/chat-search/hooks/useSearchPanel';
import { Tooltip } from '~/UI/Tooltip';

interface ChatSearchControlsProps {
  query: SearchQuery;
  vod: SearchPanelState['vod'];
  onChange: (patch: Partial<SearchQuery>) => void;
}

const resultOrderOptions: SelectOption<'newest' | 'oldest'>[] = [
  { label: 'Oldest first', value: 'oldest' },
  { label: 'Newest first', value: 'newest' },
];

export function ChatSearchControls({ query, vod, onChange }: ChatSearchControlsProps): React.JSX.Element {
  const [timeRangeOpen, setTimeRangeOpen] = useState(false);

  return (
    <div className="zenx-search-controls">
      <div className="search-bar">
        <SearchIcon aria-hidden="true" />
        <input
          autoFocus
          aria-label="Search messages"
          placeholder="Search messages or emotes…"
          maxLength={512}
          value={query.text}
          onChange={(event) => onChange({ text: event.target.value })}
        />
        {query.text && (
          <button
            type="button"
            className="clear-button"
            aria-label="Clear search"
            onClick={() => onChange({ text: '' })}
          >
            <CloseIcon aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="search-filters">
        <div className="filter-input">
          <input
            aria-label="Search username"
            placeholder="Username"
            value={query.username}
            maxLength={100}
            onChange={(event) => onChange({ username: event.target.value })}
          />
          {query.username && (
            <button
              type="button"
              className="clear-button"
              aria-label="Clear username filter"
              onClick={() => onChange({ username: '' })}
            >
              <CloseIcon aria-hidden="true" />
            </button>
          )}
        </div>
        <SelectBox
          ariaLabel="Result order"
          value={query.newestFirst ? 'newest' : 'oldest'}
          options={resultOrderOptions}
          onChange={(value) => onChange({ newestFirst: value === 'newest' })}
        />
        {vod && (
          <Tooltip content={vod.summary ? `Filtered range: ${vod.summary}` : 'Filter messages by VOD time range'}>
            <button
              type="button"
              className="time-range-toggle"
              aria-expanded={timeRangeOpen}
              data-open={timeRangeOpen || undefined}
              data-filtered={!vod.wholeVod || undefined}
              onClick={() => setTimeRangeOpen((open) => !open)}
            >
              <span>{vod.summary ?? 'Time range'}</span>
              <ChevronDownIcon aria-hidden="true" />
            </button>
          </Tooltip>
        )}
      </div>
      {vod && timeRangeOpen && <ChatSearchTimeRange range={vod} />}
    </div>
  );
}
