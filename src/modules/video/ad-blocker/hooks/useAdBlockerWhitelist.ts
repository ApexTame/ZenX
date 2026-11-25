import { useId, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import type { KickChannelSuggestion } from '~/lib/Kick/searchChannels';
import type { ModuleTextInputProps } from '~/modules/moduleDefinition';
import { normalizeChannelSlug, parseWhitelist } from '../core/preferences';
import { MaxWhitelistedChannels } from '../core/types';

export function useAdBlockerWhitelist(
  input: RefObject<HTMLInputElement | null>,
  { value, onChange, disabled }: ModuleTextInputProps,
) {
  const channels = parseWhitelist(value);
  const statusId = useId();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [displayNames, setDisplayNames] = useState<Record<string, string>>({});

  const persist = async (next: string[]): Promise<boolean> => {
    if (saving || disabled) return false;
    setSaving(true);
    setError('');
    try {
      await onChange(JSON.stringify(next));
      return true;
    } catch {
      setError('Could not save allowed channels. Try again.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const add = async (rawValue: string, username?: string): Promise<void> => {
    const channel = normalizeChannelSlug(rawValue);
    if (!channel) {
      setError('Enter a channel name, @name, or Kick channel link.');
      return;
    }
    if (channels.includes(channel)) {
      setError('This channel is already allowed.');
      return;
    }
    if (channels.length >= MaxWhitelistedChannels) {
      setError(`You can allow up to ${MaxWhitelistedChannels} channels. Remove one to add another.`);
      return;
    }
    if (await persist([...channels, channel])) {
      if (username) setDisplayNames((current) => ({ ...current, [channel]: username }));
      setDraft('');
      input.current?.focus();
    }
  };

  const remove = async (channel: string): Promise<void> => {
    if (await persist(channels.filter((entry) => entry !== channel))) {
      input.current?.focus();
    }
  };

  const select = (channel: KickChannelSuggestion): void => {
    add(channel.slug, channel.username);
  };

  const changeDraft = (next: string): void => {
    setDraft(next);
    setError('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (draft.trim()) add(draft);
    } else if (event.key === 'Backspace' && !draft && channels.length) {
      event.preventDefault();
      remove(channels[channels.length - 1]!);
    }
  };

  return {
    channels,
    statusId,
    draft,
    query: normalizeChannelSlug(draft) ?? draft.trim(),
    error,
    saving,
    displayNames,
    select,
    remove,
    changeDraft,
    onKeyDown,
  };
}
