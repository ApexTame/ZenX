import { useEffect, useRef, useState } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import {
  supportsCrossChannelKeywordAction,
  validateKeywordRule,
  createKeywordRule,
} from '~/modules/keyword-moderation/keywordModeration';
import { deleteKeywordRule, getKeywordRules, saveKeywordRule, subscribeKeywordRules } from '~/db/chatData';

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

export function useKeywordRulesEditor() {
  const lifetime = useRef<AbortController | null>(null);
  const [rules, setRules] = useState<KeywordModerationRule[]>([]);
  const [newRule, setNewRule] = useState<KeywordModerationRule | null>(null);
  const [statuses, setStatuses] = useState<Record<string, string>>({});

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    let request = 0;
    const load = (): void => {
      const token = ++request;
      void getKeywordRules().then((items) => {
        if (controller.signal.aborted || token !== request) return;
        setRules(items);
        setNewRule((current) => (items.length || current ? current : createKeywordRule(getCurrentChannelSlug())));
      });
    };
    load();
    const unsubscribe = subscribeKeywordRules(load);
    return (): void => {
      controller.abort();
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
    const controller = lifetime.current;
    void saveKeywordRule({ ...normalizedRule, phrase: normalizedRule.phrase.trim() }).then(() => {
      if (!controller || controller.signal.aborted) return;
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

  const addRule = (): void => setNewRule(createKeywordRule(getCurrentChannelSlug()));
  const updateRule = <Key extends keyof KeywordModerationRule>(
    ruleId: string,
    key: Key,
    value: KeywordModerationRule[Key],
    isNew: boolean,
  ): void => {
    setStatus(ruleId, '');
    if (isNew) setNewRule((current) => (current ? updateKeywordRule(current, key, value) : current));
    else
      setRules((current) => current.map((rule) => (rule.id === ruleId ? updateKeywordRule(rule, key, value) : rule)));
  };
  return { rules, newRule, statuses, addRule, updateRule, saveRule, removeRule };
}
