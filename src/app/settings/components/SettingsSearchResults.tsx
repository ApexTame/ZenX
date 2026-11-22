import { useMemo } from 'react';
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

  const pattern = useMemo(() => {
    const terms = getSettingsSearchTerms(query).sort((a, b) => b.length - a.length);
    if (!terms.length) return null;
    const escapedTerms = terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'));
    return new RegExp(`(${escapedTerms.join('|')})`, 'giu');
  }, [query]);

  const highlight = (text: string): ReactNode =>
    pattern ? text.split(pattern).map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part)) : text;

  return (
    <div className="zenx-settings-search-results">
      <h2 role="status">{summary}</h2>
      {results.length ? (
        <div>
          {results.map((result) => (
            <button type="button" key={result.module.id} onClick={() => onSelect(result)} onKeyDown={moveResultFocus}>
              <span>{highlight(result.module.label)}</span>
              <span>
                {highlight([result.categoryName, result.subcategoryName, ...result.parentLabels].join(' / '))}
              </span>
              {result.showDescription && <p>{highlight(result.module.description)}</p>}
            </button>
          ))}
        </div>
      ) : (
        <p>Try a setting name or category.</p>
      )}
    </div>
  );
}
