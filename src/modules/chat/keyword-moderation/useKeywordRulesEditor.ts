import { useEffect, useRef, useState } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import {
  createKeywordRule,
  getKeywordRuleChannels,
  supportsCrossChannelKeywordAction,
  validateKeywordRule,
} from '~/modules/chat/keyword-moderation/keywordRules';
import { deleteKeywordRule, getKeywordRules, saveKeywordRule, subscribeKeywordRules } from '~/db/chatData';
import type { KeywordModerationRule } from '~/types/moderation';

function currentChannel(): string {
  const { pathname, search, hostname } = window.location;
  return getKickRoute(pathname, search, hostname).channelSlug;
}

export function useKeywordRulesEditor() {
  const lifetime = useRef<AbortController | null>(null);
  const [rules, setRules] = useState<KeywordModerationRule[]>([]);
  const [draft, setDraft] = useState<KeywordModerationRule | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    let revision = 0;
    const load = (): void => {
      const request = ++revision;
      void getKeywordRules().then((items) => {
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

  const editRule = (rule = createKeywordRule(currentChannel())): void => {
    setDraft({ ...rule });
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
      const next = { ...current, ...changes };
      if (!supportsCrossChannelKeywordAction(next.action)) next.scope = 'channel';
      if (next.scope !== current.scope) next.channelSlug = next.scope === 'channel' ? channel : '';
      return next;
    });
  };
  const saveRule = async (): Promise<void> => {
    if (!draft || busy) return;
    const error = validateKeywordRule(draft);
    if (error) {
      setStatus(error);
      return;
    }
    const rule = {
      ...draft,
      phrase: draft.phrase.trim(),
      note: draft.note.trim(),
      channelSlug: draft.scope === 'shared' ? '' : getKeywordRuleChannels(draft).join(', '),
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
    if (!rules.some((rule) => rule.id === draft.id)) {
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
  return { rules, draft, ready, busy, status, editRule, cancel, updateRule, saveRule, removeRule };
}
