import { useEffect, useRef, useState } from 'react';
import { getKickRoute } from '~/common/kickRoute';
import { requireStoredSettings } from '~/db/moduleSettings';
import { normalizeChannelSlug } from '~/lib/Kick/getChannel';
import {
  AutoMessageLimit,
  createAutoMessageRule,
  autoMessageTimingDefaults,
  isMessageTrigger,
  validateAutoMessageRule,
} from '~/modules/chat/auto-messages/autoMessageRules';
import type { AutoMessageRule } from '~/modules/chat/auto-messages/autoMessageRules';
import {
  deleteAutoMessageRule,
  readAutoMessageRules,
  saveAutoMessageRule,
  subscribeAutoMessageRules,
} from '~/modules/chat/auto-messages/autoMessageStore';

export function useAutoMessagesEditor() {
  const lifetime = useRef<AbortController | null>(null);
  const pending = useRef(false);
  const original = useRef<AutoMessageRule | undefined>(undefined);
  const [rules, setRules] = useState(readAutoMessageRules);
  const [draft, setDraft] = useState<AutoMessageRule | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    const refresh = (): void => {
      if (!controller.signal.aborted) setRules(readAutoMessageRules());
    };
    const unsubscribe = subscribeAutoMessageRules(refresh);
    requireStoredSettings()
      .then(() => {
        if (controller.signal.aborted) return;
        refresh();
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setError('Could not load messages. Reopen the editor to try again.');
        setLoading(false);
      });
    return (): void => {
      controller.abort();
      unsubscribe();
    };
  }, []);

  const persist = async (write: () => Promise<void>, closeDraft = false): Promise<void> => {
    if (pending.current) return;
    const controller = lifetime.current;
    if (!controller || controller.signal.aborted) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await write();
      if (!controller.signal.aborted && closeDraft) setDraft(null);
    } catch (error: unknown) {
      if (!controller.signal.aborted)
        setError(error instanceof Error ? error.message : 'Could not save messages. Try again.');
    } finally {
      pending.current = false;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const addRule = (): void => {
    if (draft || loading || pending.current || rules.length >= AutoMessageLimit) return;
    const { pathname, search, hostname } = window.location;
    original.current = undefined;
    setDraft(createAutoMessageRule(getKickRoute(pathname, search, hostname).channelSlug));
    setError('');
  };
  const editRule = (rule: AutoMessageRule): void => {
    if (draft || pending.current) return;
    original.current = rule;
    setDraft({ ...rule });
    setError('');
  };
  const updateDraft = <Key extends keyof AutoMessageRule>(key: Key, value: AutoMessageRule[Key]): void => {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
    setError('');
  };
  const cancelDraft = (): void => {
    if (pending.current) return;
    setDraft(null);
    setError('');
  };
  const saveDraft = (): void => {
    if (!draft) return;
    const timer = draft.trigger === 'interval';
    const normalized = {
      ...draft,
      name: draft.name.trim(),
      channel: normalizeChannelSlug(draft.channel),
      username: timer ? '' : draft.username.trim().replace(/^@/u, ''),
      match: isMessageTrigger(draft.trigger) ? draft.match.trim() : '',
      intervalMinutes: timer ? draft.intervalMinutes : autoMessageTimingDefaults.intervalMinutes,
      cooldownSeconds: timer ? autoMessageTimingDefaults.cooldownSeconds : draft.cooldownSeconds,
      message: draft.message.trim(),
      emotes: draft.emotes?.filter(({ name }) => draft.message.split(/\s+/u).includes(name)),
    };
    const validation = validateAutoMessageRule(normalized);
    if (validation) {
      setError(validation);
      return;
    }
    persist(() => saveAutoMessageRule(normalized, original.current), true);
  };
  const toggleRule = (rule: AutoMessageRule, enabled: boolean): void => {
    if (!draft) persist(() => saveAutoMessageRule({ ...rule, enabled }, rule));
  };
  const removeRule = (id: string): void => {
    if (!draft) persist(() => deleteAutoMessageRule(id));
  };

  return {
    rules,
    draft,
    loading,
    busy,
    error,
    addRule,
    editRule,
    updateDraft,
    cancelDraft,
    saveDraft,
    toggleRule,
    removeRule,
  };
}
