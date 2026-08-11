import type { EmoteFilter } from '~/types/emotes';

interface EmoteMenuTabsProps {
  selected: EmoteFilter;
  onSelect: (filter: EmoteFilter) => void;
}

const filters: Array<{ value: EmoteFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'channel', label: 'Channel' },
  { value: 'seventv', label: '7TV' },
  { value: 'other', label: 'Other Channels' },
];

export function EmoteMenuTabs({ selected, onSelect }: EmoteMenuTabsProps): React.JSX.Element {
  return (
    <div className="zenx-emote-menu-tabs" aria-label="Filter emotes">
      {filters.map((filter) => (
        <button
          key={filter.value}
          className={selected === filter.value ? 'active' : ''}
          aria-pressed={selected === filter.value}
          onClick={() => onSelect(filter.value)}
        >
          {filter.label}
        </button>
      ))}
    </div>
  );
}
