import { useCallback, useEffect, useId, useState } from 'react';
import { usePopoverDismiss, usePopoverPosition } from '~/composables/usePopover';
import type { KeyboardEvent, RefObject } from 'react';
import type { ModuleTextInputProps } from '~/modules/moduleDefinition';
import { searchChannels } from '~/lib/Kick/searchChannels';
import { normalizeAdBlockerChannel, parseAdBlockerWhitelist } from '~/modules/ad-blocker/adBlockerState';

export type SuggestedChannel = Awaited<ReturnType<typeof searchChannels>>[number];

interface SearchState {
  query: string;
  channels: SuggestedChannel[];
  status: 'ready' | 'loading' | 'error';
}

function useChannelSuggestions(query: string, open: boolean): SearchState {
  const [state, setState] = useState<SearchState>({ query: '', channels: [], status: 'ready' });
  useEffect(() => {
    if (!query || !open) return;
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      setState({ query, channels: [], status: 'loading' });
      void searchChannels(query, request.signal).then(
        (channels) => {
          if (!request.signal.aborted) setState({ query, channels, status: 'ready' });
        },
        () => {
          if (!request.signal.aborted) setState({ query, channels: [], status: 'error' });
        },
      );
    }, 200);
    return (): void => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [query, open]);
  return state.query === query ? state : { query, channels: [], status: 'loading' };
}

export function useAdBlockerWhitelist(
  input: RefObject<HTMLInputElement | null>,
  { value, onChange, disabled }: ModuleTextInputProps,
  pickerRef: RefObject<HTMLDivElement | null>,
  menuRef: RefObject<HTMLDivElement | null>,
) {
  const channels = parseAdBlockerWhitelist(value);
  const listId = useId();
  const statusId = useId();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [names, setNames] = useState<Record<string, string>>({});
  const query = normalizeAdBlockerChannel(draft) ?? draft.trim();
  const search = useChannelSuggestions(query, open);
  const suggestions = search.channels.filter((channel) => !channels.includes(channel.slug)).slice(0, 8);
  const expanded = open && Boolean(query) && !saving && !disabled;
  const calculatePosition = useCallback(
    (trigger: HTMLDivElement) => {
      const rect = trigger.getBoundingClientRect();
      const desiredHeight = Math.min(300, Math.max(1, suggestions.length) * 48 + 8);
      const below = window.innerHeight - rect.bottom - 8;
      const above = rect.top - 8;
      const placement = below < desiredHeight + 6 && above > below ? 'top' : 'bottom';
      const maxHeight = Math.max(48, Math.min(desiredHeight, (placement === 'top' ? above : below) - 6));
      return {
        top: placement === 'top' ? rect.top - maxHeight - 6 : rect.bottom + 6,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
        width: rect.width,
        maxHeight,
      };
    },
    [suggestions.length],
  );
  const position = usePopoverPosition(expanded, pickerRef, calculatePosition);
  usePopoverDismiss({ open: expanded, trigger: pickerRef, content: menuRef, onDismiss: () => setOpen(false) });
  const activeIndex = Math.min(active, suggestions.length - 1);
  const status =
    search.status === 'loading'
      ? 'Searching channels…'
      : search.status === 'error'
        ? 'Channel search failed. Try another name, or press Enter to add it.'
        : suggestions.length
          ? `${suggestions.length} channel suggestions. Use the arrow keys to choose.`
          : 'No matching channels. Press Enter to add a channel name.';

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
      setActive(0);
      input.current?.focus();
    }
  };
  const remove = async (channel: string): Promise<void> => {
    if (await save(channels.filter((entry) => entry !== channel))) input.current?.focus();
  };
  const select = (channel: SuggestedChannel): void => {
    void add(channel.slug, channel.username);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing || disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      if (suggestions.length)
        setActive(
          (current) => (current + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length,
        );
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const suggestion = expanded ? suggestions[activeIndex] : undefined;
      if (suggestion) select(suggestion);
      else if (draft.trim()) void add(draft);
    } else if (event.key === 'Backspace' && !draft && channels.length && !saving) {
      event.preventDefault();
      void remove(channels[channels.length - 1]!);
    }
  };

  return {
    channels,
    position,
    listId,
    statusId,
    draft,
    error,
    saving,
    names,
    suggestions,
    expanded,
    activeIndex,
    status,
    loading: search.status === 'loading',
    select,
    remove,
    onKeyDown,
    setOpen,
    setActive,
    changeDraft(value: string): void {
      setDraft(value);
      setError('');
      setActive(0);
      setOpen(true);
    },
  };
}
