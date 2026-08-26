import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import Toggle from '~/app/settings/components/Inputs/Toggle';
import { deleteKeywordRule, saveKeywordRule } from '~/db/chatData';
import type { KeywordModerationRule } from '~/types/moderation';

interface KeywordRuleListProps {
  rules: KeywordModerationRule[];
  onEdit: (rule: KeywordModerationRule) => void;
}

export function KeywordRuleList({ rules, onEdit }: KeywordRuleListProps): React.JSX.Element {
  if (!rules.length) {
    return <div className="zenx-keyword-empty">No keyword rules yet. Add one to start filtering chat.</div>;
  }

  return (
    <div className="zenx-keyword-list">
      {rules.map((rule) => (
        <div className="zenx-keyword-rule" key={rule.id}>
          <button className="zenx-keyword-rule-main" onClick={() => onEdit(rule)}>
            <span className="zenx-keyword-rule-title">{rule.phrase}</span>
            <span>{rule.note || `${rule.matchMode} · ${rule.action}`}</span>
          </button>
          <Toggle
            value={rule.enabled}
            label={`${rule.enabled ? 'Disable' : 'Enable'} ${rule.phrase}`}
            disabled={false}
            onChange={(enabled) => void saveKeywordRule({ ...rule, enabled })}
          />
          <button
            className="zenx-keyword-delete"
            aria-label={`Delete ${rule.phrase}`}
            onClick={() => void deleteKeywordRule(rule.id)}
          >
            <DeleteIcon aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
