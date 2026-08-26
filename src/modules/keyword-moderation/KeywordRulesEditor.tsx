import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import { useEffect, useState } from 'react';
import { supportsCrossChannelKeywordAction, validateKeywordRule } from '~/common/moderation';
import { getKeywordRules, saveKeywordRule, subscribeKeywordRules } from '~/db/chatData';
import { KeywordRuleForm } from '~/modules/keyword-moderation/components/KeywordRuleForm';
import { KeywordRuleList } from '~/modules/keyword-moderation/components/KeywordRuleList';
import { createKeywordRule } from '~/modules/keyword-moderation/keywordModeration';
import type { KeywordModerationRule } from '~/types/moderation';

function getCurrentChannelSlug(): string {
  if (typeof window === 'undefined') return '';
  return window.location.pathname.split('/').filter(Boolean)[0] ?? '';
}

function normalizeRuleScope(rule: KeywordModerationRule): KeywordModerationRule {
  if (supportsCrossChannelKeywordAction(rule.action) && rule.scope === 'shared') {
    return { ...rule, channelSlug: '' };
  }
  return { ...rule, scope: 'channel', channelSlug: getCurrentChannelSlug() };
}

export function KeywordRulesEditor(): React.JSX.Element {
  const [rules, setRules] = useState<KeywordModerationRule[]>([]);
  const [draft, setDraft] = useState<KeywordModerationRule | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    let active = true;
    const load = (): void => {
      void getKeywordRules().then((items) => {
        if (active) setRules(items);
      });
    };
    load();
    const unsubscribe = subscribeKeywordRules(load);
    return (): void => {
      active = false;
      unsubscribe();
    };
  }, []);

  const updateDraft = <Key extends keyof KeywordModerationRule>(key: Key, value: KeywordModerationRule[Key]): void => {
    setDraft((current) => {
      if (!current) return current;
      const next = { ...current, [key]: value };
      if (key === 'action') return normalizeRuleScope(next);
      if (key !== 'scope') return next;
      return value === 'channel' ? { ...next, channelSlug: getCurrentChannelSlug() } : { ...next, channelSlug: '' };
    });
  };

  const saveDraft = (): void => {
    if (!draft) return;
    const normalizedDraft = normalizeRuleScope(draft);
    const error = validateKeywordRule(normalizedDraft);
    if (error) {
      setStatus(error);
      return;
    }
    void saveKeywordRule({ ...normalizedDraft, phrase: normalizedDraft.phrase.trim() }).then(() => {
      setDraft(null);
      setStatus('Rule saved.');
    });
  };

  return (
    <div className="zenx-keyword-editor">
      {draft ? (
        <KeywordRuleForm
          draft={draft}
          status={status}
          onCancel={() => setDraft(null)}
          onSave={saveDraft}
          onUpdate={updateDraft}
        />
      ) : (
        <>
          <div className="zenx-keyword-toolbar">
            <button
              className="primary"
              onClick={() => {
                setStatus('');
                setDraft(createKeywordRule(getCurrentChannelSlug()));
              }}
            >
              <AddIcon aria-hidden="true" /> Add rule
            </button>
          </div>
          {status && <div className="zenx-keyword-status">{status}</div>}
          <KeywordRuleList
            rules={rules}
            onEdit={(rule) => {
              setStatus('');
              setDraft(normalizeRuleScope(rule));
            }}
          />
        </>
      )}
    </div>
  );
}
