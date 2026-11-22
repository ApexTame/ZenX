import { useId, useState } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import type { KickChannelSuggestion } from '~/lib/Kick/searchChannels';
import { normalizeAdBlockerChannel, parseAdBlockerWhitelist } from '~/modules/video/ad-blocker/adBlockerState';
import type { ModuleTextInputProps } from '~/modules/moduleDefinition';

export function useAdBlockerWhitelist(
  input: RefObject<HTMLInputElement | null>,
  { value, onChange, disabled }: ModuleTextInputProps,
) {
  const channels = parseAdBlockerWhitelist(value);
  const statusId = useId();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});

  const save = async (next: string[]): Promise<boolean> => {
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

  const add = async (value: string, username?: string): Promise<void> => {
    const channel = normalizeAdBlockerChannel(value);
    if (!channel) {
      setError('Enter a channel name, @name, or Kick channel link.');
      return;
    }
    if (channels.includes(channel)) {
      setError('This channel is already allowed.');
      return;
    }
    if (channels.length >= 100) {
      setError('You can allow up to 100 channels. Remove one to add another.');
      return;
    }
    if (await save([...channels, channel])) {
      if (username) setNames((current) => ({ ...current, [channel]: username }));
      setDraft('');
      input.current?.focus();
    }
  };

  const remove = async (channel: string): Promise<void> => {
    if (await save(channels.filter((entry) => entry !== channel))) input.current?.focus();
  };

  const select = (channel: KickChannelSuggestion): void => {
    void add(channel.slug, channel.username);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (draft.trim()) void add(draft);
    } else if (event.key === 'Backspace' && !draft && channels.length) {
      event.preventDefault();
      void remove(channels[channels.length - 1]!);
    }
  };

  return {
    channels,
    statusId,
    draft,
    query: normalizeAdBlockerChannel(draft) ?? draft.trim(),
    error,
    saving,
    names,
    select,
    remove,
    onKeyDown,
    changeDraft(value: string): void {
      setDraft(value);
      setError('');
    },
  };
}
