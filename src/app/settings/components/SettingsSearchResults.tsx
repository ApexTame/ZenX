import type { SettingsSearchResult } from '~/app/settings/settings';

interface SettingsSearchResultsProps {
  query: string;
  results: SettingsSearchResult[];
  onSelect: (result: SettingsSearchResult) => void;
}

export function SettingsSearchResults({ query, results, onSelect }: SettingsSearchResultsProps): React.JSX.Element {
  const resultLabel = results.length === 1 ? 'result' : 'results';

  return (
    <div className="zenx-settings-search-results">
      <span className="zenx-settings-search-summary">
        {results.length} {resultLabel} for &quot;{query.trim()}&quot;
      </span>
      <div className="zenx-settings-search-card">
        {results.length ? (
          results.map((result) => (
            <button className="zenx-settings-search-result" key={result.module.id} onClick={() => onSelect(result)}>
              <span>{result.module.label}</span>
              <span className="zenx-settings-search-path">
                {result.categoryName} &gt; {result.subcategoryName}
              </span>
            </button>
          ))
        ) : (
          <span className="zenx-settings-search-empty">No settings found.</span>
        )}
      </div>
    </div>
  );
}
