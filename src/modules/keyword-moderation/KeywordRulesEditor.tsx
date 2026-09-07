import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import { useEffect, useState } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import {
  supportsCrossChannelKeywordAction,
  validateKeywordRule,
  createKeywordRule,
} from '~/modules/keyword-moderation/keywordModeration';
import { deleteKeywordRule, getKeywordRules, saveKeywordRule, subscribeKeywordRules } from '~/db/chatData';
import { KeywordRuleForm } from '~/modules/keyword-moderation/components/KeywordRuleForm';

import type { KeywordModerationRule } from '~/types/moderation';

function getCurrentChannelSlug(): string {
  if (typeof window === 'undefined') return '';
  const { pathname, search, hostname } = window.location;
  return getKickRoute(pathname, search, hostname).channelSlug;
}

function normalizeRuleScope(rule: KeywordModerationRule): KeywordModerationRule {
  if (supportsCrossChannelKeywordAction(rule.action) && rule.scope === 'shared') {
    return { ...rule, channelSlug: '' };
  }
  return { ...rule, scope: 'channel', channelSlug: rule.channelSlug || getCurrentChannelSlug() };
}

function updateKeywordRule<Key extends keyof KeywordModerationRule>(
  rule: KeywordModerationRule,
  key: Key,
  value: KeywordModerationRule[Key],
): KeywordModerationRule {
  const next = { ...rule, [key]: value };
  if (key === 'action') return normalizeRuleScope(next);
  if (key !== 'scope') return next;
  return next.scope === 'channel' ? { ...next, channelSlug: getCurrentChannelSlug() } : { ...next, channelSlug: '' };
}

export function KeywordRulesEditor(): React.JSX.Element {
  const [rules, setRules] = useState<KeywordModerationRule[]>([]);
  const [newRule, setNewRule] = useState<KeywordModerationRule | null>(null);
  const [statuses, setStatuses] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const load = (): void => {
      void getKeywordRules().then((items) => {
        if (!active) return;
        setRules(items);
        setNewRule((current) => (items.length || current ? current : createKeywordRule(getCurrentChannelSlug())));
      });
    };
    load();
    const unsubscribe = subscribeKeywordRules(load);
    return (): void => {
      active = false;
      unsubscribe();
    };
  }, []);

  const setStatus = (ruleId: string, status: string): void => {
    setStatuses((current) => ({ ...current, [ruleId]: status }));
  };

  const saveRule = (rule: KeywordModerationRule, isNew: boolean): void => {
    const normalizedRule = normalizeRuleScope(rule);
    const error = validateKeywordRule(normalizedRule);
    if (error) {
      setStatus(rule.id, error);
      return;
    }
    void saveKeywordRule({ ...normalizedRule, phrase: normalizedRule.phrase.trim() }).then(() => {
      setStatus(rule.id, 'Rule saved.');
      if (isNew) setNewRule(null);
    });
  };

  const removeRule = (ruleId: string, isNew: boolean): void => {
    setStatuses((current) => {
      const next = { ...current };
      delete next[ruleId];
      return next;
    });

    if (isNew) {
      setNewRule(rules.length ? null : createKeywordRule(getCurrentChannelSlug()));
      return;
    }

    setRules((current) => current.filter((rule) => rule.id !== ruleId));
    void deleteKeywordRule(ruleId);
  };

  return (
    <div className="zenx-keyword-editor">
      <div className="zenx-keyword-toolbar zenx-editor-panel-heading">
        <div>
          <span className="zenx-editor-panel-title">Moderation rules</span>
          <span className="zenx-editor-panel-description">
            Review blocked patterns and control which rules are active.
          </span>
        </div>
        <button
          className="primary"
          disabled={newRule !== null}
          onClick={() => setNewRule(createKeywordRule(getCurrentChannelSlug()))}
        >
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
            onUpdate={(key, value) => {
              setStatus(rule.id, '');
              setRules((current) =>
                current.map((item) => (item.id === rule.id ? updateKeywordRule(item, key, value) : item)),
              );
            }}
          />
        ))}
        {newRule && (
          <KeywordRuleForm
            draft={newRule}
            status={statuses[newRule.id] ?? ''}
            onDelete={() => removeRule(newRule.id, true)}
            onSave={() => saveRule(newRule, true)}
            onUpdate={(key, value) => {
              setStatus(newRule.id, '');
              setNewRule((current) => (current ? updateKeywordRule(current, key, value) : current));
            }}
          />
        )}
      </div>
    </div>
  );
}
