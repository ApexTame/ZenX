import { useState } from 'react';
import type { NukePatternSuggestion } from '../nukePatterns';

export function NukePatternGenerator({
  findPatterns,
}: {
  findPatterns: () => NukePatternSuggestion[];
}): React.JSX.Element {
  const [suggestions, setSuggestions] = useState<NukePatternSuggestion[] | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [copyError, setCopyError] = useState(false);
  return (
    <div className="zenx-nuke-patterns">
      <button
        className="zenx-command-helper-button"
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => {
          setSuggestions(findPatterns());
          setCopied(null);
        }}
      >
        Find spam patterns
      </button>
      {suggestions?.length === 0 && <div>No repeated patterns found across multiple users.</div>}
      {suggestions?.map((suggestion) => (
        <div key={suggestion.pattern} className="zenx-nuke-pattern">
          <div>
            {suggestion.label} · {suggestion.messageCount} messages · {suggestion.userCount} users
          </div>
          <code>{suggestion.pattern}</code>
          <button
            className="zenx-command-helper-button"
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              void navigator.clipboard
                .writeText(suggestion.pattern)
                .then(() => {
                  setCopied(suggestion.pattern);
                  setCopyError(false);
                })
                .catch(() => setCopyError(true));
            }}
          >
            {copied === suggestion.pattern ? 'Copied' : 'Copy pattern'}
          </button>
        </div>
      ))}
      {copyError && <div>Select the pattern above and copy it manually.</div>}
    </div>
  );
}
