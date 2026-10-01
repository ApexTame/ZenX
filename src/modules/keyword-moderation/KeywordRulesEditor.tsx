import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import { KeywordRuleForm } from '~/modules/keyword-moderation/components/KeywordRuleForm';
import { useKeywordRulesEditor } from '~/modules/keyword-moderation/useKeywordRulesEditor';

export function KeywordRulesEditor(): React.JSX.Element {
  const { rules, newRule, statuses, addRule, updateRule, saveRule, removeRule } = useKeywordRulesEditor();
  return (
    <div className="zenx-keyword-editor">
      <div className="zenx-keyword-toolbar zenx-editor-panel-heading">
        <div>
          <span className="zenx-editor-panel-title">Moderation rules</span>
          <span className="zenx-editor-panel-description">
            Review blocked patterns and control which rules are active.
          </span>
        </div>
        <button className="primary" disabled={newRule !== null} onClick={addRule}>
          <AddIcon aria-hidden="true" /> Add rule
        </button>
      </div>

      <div className="zenx-keyword-rules">
        {rules.map((rule) => (
          <KeywordRuleForm
            draft={rule}
            status={statuses[rule.id] ?? ''}
            key={rule.id}
            onDelete={() => removeRule(rule.id, false)}
            onSave={() => saveRule(rule, false)}
            onUpdate={(key, value) => updateRule(rule.id, key, value, false)}
          />
        ))}
        {newRule && (
          <KeywordRuleForm
            draft={newRule}
            status={statuses[newRule.id] ?? ''}
            onDelete={() => removeRule(newRule.id, true)}
            onSave={() => saveRule(newRule, true)}
            onUpdate={(key, value) => updateRule(newRule.id, key, value, true)}
          />
        )}
      </div>
    </div>
  );
}
