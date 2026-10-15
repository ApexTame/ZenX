import { useRef } from 'react';

const tabs = ['Messages', 'Info'] as const;
export type AutoMessagesTab = (typeof tabs)[number];

interface AutoMessagesTabsProps {
  selected: AutoMessagesTab;
  panelId: string;
  onSelect: (tab: AutoMessagesTab) => void;
}

export function AutoMessagesTabs({ selected, onSelect, panelId }: AutoMessagesTabsProps): React.JSX.Element {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  return (
    <div className="zenx-auto-message-tabs" role="tablist" aria-label="Saved Messages">
      {tabs.map((tab, index) => (
        <button
          key={tab}
          ref={(node) => {
            buttons.current[index] = node;
          }}
          aria-controls={panelId}
          role="tab"
          aria-selected={selected === tab}
          tabIndex={selected === tab ? 0 : -1}
          onClick={() => onSelect(tab)}
          onKeyDown={(event) => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index;
            onSelect(tabs[next]!);
            buttons.current[next]?.focus();
          }}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}
