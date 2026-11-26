import { useState } from 'react';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SelectOption } from '~/app/settings/components/inputs/SelectBox';
import type { KeywordModerationRule, KeywordRuleMatchMode } from '~/types/moderation';
import { buildKeywordRegex, getPhraseError, testKeywordRule } from '../rules';

const MatchModeOptions: SelectOption<KeywordRuleMatchMode>[] = [
  { label: 'Contains', value: 'contains', description: 'Matches anywhere in a message.' },
  { label: 'Whole word', value: 'word', description: 'Matches standalone words only.' },
  { label: 'Exact message', value: 'exact', description: 'Matches the entire message.' },
  { label: 'Regex', value: 'pattern', description: 'Matches a custom regular expression.' },
];

interface KeywordPatternFieldProps {
  rule: KeywordModerationRule;
  onChange: (changes: Partial<KeywordModerationRule>) => void;
}

export function KeywordPatternField({ rule, onChange }: KeywordPatternFieldProps): React.JSX.Element {
  const [sample, setSample] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const isRegex = rule.matchMode === 'pattern';
  const error = getPhraseError(rule);
  const testResult = !error && sample.trim() ? testKeywordRule(rule, sample) : null;

  const copyRegex = async (): Promise<void> => {
    try {
      const trimmed = rule.phrase.trim();
      const formatted = trimmed.startsWith('/') ? trimmed : `/${trimmed}/iu`;
      await navigator.clipboard.writeText(formatted);
      setCopyStatus('Regex copied.');
    } catch {
      setCopyStatus('Could not copy regex.');
    }
  };

  return (
    <div className="zenx-keywords-pattern-block">
      <div className="zenx-keywords-pattern-grid">
        <label>
          <span>Match type</span>
          <SelectBox
            ariaLabel="Match type"
            value={rule.matchMode}
            options={MatchModeOptions}
            onChange={(matchMode) => onChange({ matchMode })}
          />
        </label>
        <label>
          <span>{isRegex ? 'Regex pattern' : 'Blocked phrase'}</span>
          <input
            value={rule.phrase}
            placeholder={isRegex ? '(free|cheap)\\s+nitro' : 'free nitro'}
            spellCheck={false}
            onChange={(event) => {
              onChange({ phrase: event.target.value });
              setCopyStatus('');
            }}
          />
        </label>
      </div>
      <div className="zenx-keywords-tools">
        <span>
          {isRegex
            ? 'Accepts raw patterns or /pattern/flags. ReDoS-checked.'
            : 'Automatically catches case, spacing, and lookalike character evasion.'}
        </span>
        {isRegex ? (
          <button type="button" className="zenx-editor-button" disabled={Boolean(error)} onClick={() => copyRegex()}>
            Copy regex
          </button>
        ) : (
          <button
            type="button"
            className="zenx-editor-button"
            disabled={Boolean(error)}
            onClick={() =>
              onChange({
                phrase: buildKeywordRegex(rule.phrase, rule.matchMode === 'pattern' ? 'contains' : rule.matchMode),
                matchMode: 'pattern',
              })
            }
          >
            Convert to regex
          </button>
        )}
      </div>
      {rule.phrase && error && (
        <div className="zenx-keywords-error" role="alert">
          {error}
        </div>
      )}
      {copyStatus && (
        <div className="zenx-keywords-hint" role="status">
          {copyStatus}
        </div>
      )}
      <label>
        <span>Test a message</span>
        <input
          value={sample}
          placeholder="Type a sample message to test this rule"
          onChange={(event) => setSample(event.target.value)}
        />
      </label>
      {testResult && (
        <div className="zenx-keywords-test" data-matched={testResult.matched || undefined} role="status">
          {testResult.matched ? `Matches${testResult.excerpt ? `: “${testResult.excerpt}”` : '.'}` : 'Does not match.'}
        </div>
      )}
    </div>
  );
}
