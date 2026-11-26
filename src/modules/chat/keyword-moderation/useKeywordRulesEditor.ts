import { useEffect, useMemo, useRef, useState } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import { deleteKeywordRule, getKeywordRules, saveKeywordRule, subscribeKeywordRules } from '~/db/chatData';
import type { KeywordModerationRule } from '~/types/moderation';
import { createKeywordRule, getRuleChannels, getRuleProtectRoles, validateKeywordRule } from './rules';

function currentChannel(): string {
  const { pathname, search, hostname } = window.location;
  return getKickRoute(pathname, search, hostname).channelSlug;
}

export function useKeywordRulesEditor() {
  const lifetime = useRef<AbortController | null>(null);
  const [rules, setRules] = useState<KeywordModerationRule[]>([]);
  const [draft, setDraft] = useState<KeywordModerationRule | null>(null);
  const [query, setQuery] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    let revision = 0;

    const load = (): void => {
      const request = ++revision;
      getKeywordRules().then((items) => {
        if (controller.signal.aborted || request !== revision) return;
        setRules(items);
        setReady(true);
      });
    };

    load();
    const unsubscribe = subscribeKeywordRules(load);
    return (): void => {
      controller.abort();
      unsubscribe();
    };
  }, []);

  const filteredRules = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rules;
    return rules.filter((rule) => {
      const haystack = `${rule.note} ${rule.phrase} ${rule.channelSlug} ${rule.action}`.toLowerCase();
      return haystack.includes(needle);
    });
  }, [query, rules]);

  const isExistingDraft = Boolean(draft && rules.some((rule) => rule.id === draft.id));

  const editRule = (rule = createKeywordRule(currentChannel())): void => {
    setDraft({
      ...rule,
      protectRoles: getRuleProtectRoles(rule),
      reason: rule.reason ?? '',
    });
    setStatus('');
  };

  const duplicateRule = (source: KeywordModerationRule): void => {
    const baseName = source.note.trim();
    setDraft({
      ...source,
      id: crypto.randomUUID(),
      note: baseName ? `${baseName} (copy)` : '',
      protectRoles: getRuleProtectRoles(source),
      reason: source.reason ?? '',
    });
    setStatus('');
  };

  const cancel = (): void => {
    setDraft(null);
    setStatus('');
  };

  const updateRule = (changes: Partial<KeywordModerationRule>): void => {
    const channel = currentChannel();
    setStatus('');
    setDraft((current) => {
      if (!current) return null;
      const next: KeywordModerationRule = { ...current, ...changes };
      if (next.scope !== current.scope) {
        next.channelSlug = next.scope === 'channel' ? channel : '';
      }
      return next;
    });
  };

  const toggleRule = async (rule: KeywordModerationRule, enabled: boolean): Promise<void> => {
    if (busy) return;
    try {
      await saveKeywordRule({ ...rule, enabled });
    } catch {
      if (!lifetime.current?.signal.aborted) setStatus('Could not update rule.');
    }
  };

  const saveRule = async (): Promise<void> => {
    if (!draft || busy) return;
    const error = validateKeywordRule(draft);
    if (error) {
      setStatus(error);
      return;
    }

    const rule: KeywordModerationRule = {
      ...draft,
      phrase: draft.phrase.trim(),
      note: draft.note.trim(),
      reason: draft.reason?.trim() ?? '',
      protectRoles: getRuleProtectRoles(draft),
      channelSlug: draft.scope === 'shared' ? '' : getRuleChannels(draft).join(', '),
    };

    const controller = lifetime.current;
    setBusy(true);
    try {
      await saveKeywordRule(rule);
      if (controller?.signal.aborted) return;
      setDraft(null);
      setStatus('Rule saved.');
    } catch {
      if (!controller?.signal.aborted) setStatus('Could not save the rule. Try again.');
    } finally {
      if (!controller?.signal.aborted) setBusy(false);
    }
  };

  const removeRule = async (): Promise<void> => {
    if (!draft || busy) return;
    if (!isExistingDraft) {
      cancel();
      return;
    }

    const controller = lifetime.current;
    setBusy(true);
    try {
      await deleteKeywordRule(draft.id);
      if (controller?.signal.aborted) return;
      setDraft(null);
      setStatus('Rule deleted.');
    } catch {
      if (!controller?.signal.aborted) setStatus('Could not delete the rule. Try again.');
    } finally {
      if (!controller?.signal.aborted) setBusy(false);
    }
  };

  return {
    rules,
    filteredRules,
    draft,
    isExistingDraft,
    query,
    ready,
    busy,
    status,
    setQuery,
    editRule,
    duplicateRule,
    toggleRule,
    cancel,
    updateRule,
    saveRule,
    removeRule,
  };
}
