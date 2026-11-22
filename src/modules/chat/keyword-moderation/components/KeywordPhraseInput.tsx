import { useState } from 'react';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import {
  createKeywordPhraseMatcher,
  generateKeywordRegex,
  getKeywordPhraseError,
} from '~/modules/chat/keyword-moderation/keywordRules';
import type { KeywordModerationRule, KeywordRuleMatchMode } from '~/types/moderation';

const matchOptions: SelectOption<KeywordRuleMatchMode>[] = [
  { label: 'Contains', value: 'contains' },
  { label: 'Exact message', value: 'exact' },
  { label: 'Regex', value: 'pattern' },
];

interface KeywordPhraseInputProps {
  rule: KeywordModerationRule;
  onChange: (changes: Partial<KeywordModerationRule>) => void;
}

export function KeywordPhraseInput({ rule, onChange }: KeywordPhraseInputProps): React.JSX.Element {
  const [testMessage, setTestMessage] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const regex = rule.matchMode === 'pattern';
  const error = getKeywordPhraseError(rule);
  const matches = !error && createKeywordPhraseMatcher(rule)(testMessage);
  const copyRegex = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(new RegExp(rule.phrase.trim(), 'iu').toString());
      setCopyStatus('Regex copied.');
    } catch {
      setCopyStatus('Could not copy. Select the regex and copy it manually.');
    }
  };
  return (
    <div className="zenx-keyword-phrase">
      <div className="zenx-keyword-pattern-input">
        <label>
          <span>Match</span>
          <SelectBox
            ariaLabel="Match type"
            value={rule.matchMode}
            options={matchOptions}
            onChange={(matchMode) => onChange({ matchMode })}
          />
        </label>
        <label>
          <span>{regex ? 'Regex' : 'Phrase'}</span>
          <input
            value={rule.phrase}
            placeholder={regex ? 'free\\s+followers' : 'free followers'}
            spellCheck={false}
            onChange={(event) => {
              onChange({ phrase: event.target.value });
              setCopyStatus('');
            }}
          />
        </label>
      </div>
      <div className="zenx-keyword-pattern-tools">
        {regex ? (
          <>
            <span>Case insensitive. Enter the pattern without /slashes/.</span>
            <button className="zenx-settings-editor-button" disabled={Boolean(error)} onClick={() => void copyRegex()}>
              Copy regex
            </button>
          </>
        ) : (
          <>
            <span>{rule.matchMode === 'exact' ? 'Matches the whole message.' : 'Matches anywhere in a message.'}</span>
            <button
              className="zenx-settings-editor-button"
              disabled={Boolean(error)}
              onClick={() =>
                onChange({
                  phrase: generateKeywordRegex(rule.phrase, rule.matchMode === 'exact'),
                  matchMode: 'pattern',
                })
              }
            >
              Generate regex
            </button>
          </>
        )}
      </div>
      {rule.phrase && error && <div role="alert">{error}</div>}
      {copyStatus && <div role="status">{copyStatus}</div>}
      <label>
        <span>Test a message</span>
        <input
          value={testMessage}
          placeholder="Try a message without taking action"
          onChange={(event) => setTestMessage(event.target.value)}
        />
      </label>
      {testMessage && (
        <div className="zenx-keyword-test" role="status">
          {error ? 'Fix the phrase or regex first.' : matches ? 'Matches this rule.' : 'Does not match.'}
        </div>
      )}
    </div>
  );
}
