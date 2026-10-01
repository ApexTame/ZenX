import { useState } from 'react';
import { useChatContext } from '~/app/chat/ChatContext';
import { retainChatItems } from '~/common/chat/chatFeed';
import {
  getActionPatternSuggestions,
  type ActionPatternSuggestion,
} from '~/modules/custom-commands/commands/action/actionPatterns';

export function ActionPatternGenerator(): React.JSX.Element {
  const { timeline, settings, moderation } = useChatContext();
  const [suggestions, setSuggestions] = useState<ActionPatternSuggestion[] | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [copyError, setCopyError] = useState(false);
  const [expandedPattern, setExpandedPattern] = useState<string | null>(null);

  const findPatterns = (): void => {
    const items = retainChatItems(timeline.getItems(), settings.performance.historyLimit).filter(
      (item) => item.kind === 'message' && moderation.canModerate(item.message),
    );
    setSuggestions(getActionPatternSuggestions(items));
    setCopied(null);
    setCopyError(false);
    setExpandedPattern(null);
  };
  const copyPattern = async (pattern: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(pattern);
      setCopied(pattern);
      setCopyError(false);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <div className="zenx-action-patterns">
      <button
        className="zenx-command-helper-button"
        onPointerDown={(event) => event.preventDefault()}
        onClickCapture={(event) => {
          event.stopPropagation();
          findPatterns();
        }}
      >
        Find patterns in recent chat
      </button>
      {suggestions && <div>Review the matches, then copy a pattern into your /action command.</div>}
      {suggestions?.length === 0 && <div>No repeated patterns found across multiple users.</div>}
      {suggestions?.map((suggestion) => (
        <div className="zenx-action-pattern" key={suggestion.pattern}>
          <span className="zenx-action-pattern-label">{suggestion.label}</span>
          <span className="zenx-action-pattern-value">{suggestion.pattern}</span>
          <button
            className="zenx-command-helper-button"
            aria-expanded={expandedPattern === suggestion.pattern}
            onPointerDown={(event) => event.preventDefault()}
            onClickCapture={(event) => {
              event.stopPropagation();
              setExpandedPattern((current) => (current === suggestion.pattern ? null : suggestion.pattern));
            }}
          >
            {expandedPattern === suggestion.pattern ? 'Hide' : 'Review'} {suggestion.messages.length} messages from{' '}
            {suggestion.userCount} users
          </button>
          {expandedPattern === suggestion.pattern && (
            <div className="zenx-action-pattern-matches">
              {suggestion.messages.map((message) => (
                <div key={message.id}>
                  <span className="zenx-action-pattern-label">{message.sender.username}: </span>
                  {message.content}
                </div>
              ))}
            </div>
          )}
          <button
            className="zenx-command-helper-button"
            onPointerDown={(event) => event.preventDefault()}
            onClickCapture={(event) => {
              event.stopPropagation();
              void copyPattern(suggestion.pattern);
            }}
          >
            {copied === suggestion.pattern ? 'Copied' : 'Copy pattern'}
          </button>
        </div>
      ))}
      {copyError && <div>Could not copy. Select the pattern above and copy it manually.</div>}
    </div>
  );
}
