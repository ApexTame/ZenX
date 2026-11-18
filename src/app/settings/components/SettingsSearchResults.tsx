import type { KeyboardEvent, ReactNode } from 'react';
import { getSettingsSearchTerms } from '~/app/settings/settings';
import type { SettingsSearchResult } from '~/app/settings/settings';

interface SettingsSearchResultsProps {
  query: string;
  results: SettingsSearchResult[];
  onSelect: (result: SettingsSearchResult) => void;
}

function moveResultFocus(event: KeyboardEvent<HTMLButtonElement>): void {
  const { key, currentTarget } = event;
  if (key !== 'ArrowDown' && key !== 'ArrowUp') return;
  const next = key === 'ArrowDown' ? currentTarget.nextElementSibling : currentTarget.previousElementSibling;
  event.preventDefault();
  if (next instanceof HTMLButtonElement) next.focus();
  else if (key === 'ArrowUp') document.getElementById('zenx-settings-search')?.focus();
}

export function SettingsSearchResults({ query, results, onSelect }: SettingsSearchResultsProps): React.JSX.Element {
  const resultLabel = results.length === 1 ? 'match' : 'matches';
  const searchText = query.trim();
  const summary = results.length
    ? `${results.length} ${resultLabel} for “${searchText}”`
    : `No settings match “${searchText}”.`;
  const terms = getSettingsSearchTerms(query).sort((a, b) => b.length - a.length);
  const escapedTerms = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'));
  const pattern = new RegExp(`(${escapedTerms.join('|')})`, 'giu');
  const highlight = (text: string): ReactNode =>
    text.split(pattern).map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part));

  return (
    <div className="zenx-settings-search-results">
      <h2 role="status" className="zenx-settings-search-summary">
        {summary}
      </h2>
      {results.length ? (
        <div className="zenx-settings-search-card">
          {results.map((result) => (
            <button
              type="button"
              className="zenx-settings-search-result"
              key={result.module.id}
              onClick={() => onSelect(result)}
              onKeyDown={moveResultFocus}
            >
              <span className="zenx-settings-search-result-label">{highlight(result.module.label)}</span>
              <span className="zenx-settings-search-path">
                {highlight(result.categoryName)} / {highlight(result.subcategoryName)}
              </span>
              {result.showDescription && (
                <span className="zenx-settings-search-result-description">{highlight(result.module.description)}</span>
              )}
            </button>
          ))}
        </div>
      ) : (
        <p className="zenx-settings-search-help">Try a setting name or category.</p>
      )}
    </div>
  );
}
