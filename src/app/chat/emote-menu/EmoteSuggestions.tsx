import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { captureEditorSelection, insertEditorEmote, prefixEditorQuery } from '~/modules/emote-button/emoteEditor';
import { getMatchingEmotes, getQuickEmoteQuery, getSuggestionIndex } from '~/common/chat/emoteMenuModel';
import { getQuickCommandQuery } from '~/modules/custom-commands/commandRegistry';
import type { SuggestionArrow } from '~/common/chat/emoteMenuModel';
import type { ChatEmote } from '~/types/emotes';

interface EmoteSuggestionsProps {
  emotes: ChatEmote[];
  enabled: boolean;
}

interface SuggestionQuery {
  text: string;
  length: number;
}

function isSuggestionArrow(key: string): key is SuggestionArrow {
  return key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown';
}

function consumeKeyboardEvent(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

function getCaretOffset(editor: HTMLElement): number {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return (editor.textContent ?? '').length;
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.endContainer)) return (editor.textContent ?? '').length;

  const beforeCaret = range.cloneRange();
  beforeCaret.selectNodeContents(editor);
  beforeCaret.setEnd(range.endContainer, range.endOffset);
  return beforeCaret.toString().length;
}

function readQuery(editor: HTMLElement): SuggestionQuery | null {
  const text = editor.textContent ?? '';
  const beforeCaret = text.slice(0, getCaretOffset(editor));
  const match = beforeCaret.match(/(?:^|\s):([\w-]{1,40})$/u);
  const query = match?.[1];
  return query ? { text: query, length: query.length + 1 } : null;
}

function getPosition(editor: HTMLElement): React.CSSProperties {
  const input = editor.closest<HTMLElement>('#chat-input-wrapper') ?? editor;
  const chat = editor.closest<HTMLElement>('#channel-chatroom') ?? input;
  const inputBounds = input.getBoundingClientRect();
  const chatBounds = chat.getBoundingClientRect();
  const left = Math.max(6, chatBounds.left + 6);
  const right = Math.min(window.innerWidth - 6, chatBounds.right - 6);

  return { left, width: right - left, bottom: window.innerHeight - inputBounds.top + 7 };
}

function hideNativeSuggestions(hidden: Set<HTMLElement>): void {
  const hide = (element: HTMLElement): void => {
    element.classList.add('zenx-native-suggestions-hidden');
    hidden.add(element);
  };
  const panel = document.querySelector<HTMLElement>('#chat-emote-suggestion-panel');
  if (panel) hide(panel);
  document.querySelectorAll<HTMLElement>('.bg-surface-base.rounded-t').forEach((surface) => {
    if (surface.closest('#chat-command-suggestion-panel')) return;
    const list = surface.querySelector<HTMLElement>(':scope > div > ul');
    const empty = list?.textContent?.trim() === 'No emote results';
    if (empty || list?.querySelector('img')) hide(surface);
  });
}

export function EmoteSuggestions({ emotes, enabled }: EmoteSuggestionsProps): React.JSX.Element | null {
  const [editor, setEditor] = useState<HTMLElement | null>(null);
  const [query, setQuery] = useState<SuggestionQuery | null>(null);
  const [selected, setSelected] = useState(0);
  const [position, setPosition] = useState<React.CSSProperties>({});
  const queryRef = useRef<SuggestionQuery | null>(null);

  const refresh = useCallback(
    (target: HTMLElement): void => {
      const next = enabled ? readQuery(target) : null;
      if (next?.text !== queryRef.current?.text || next?.length !== queryRef.current?.length) {
        queryRef.current = next;
        setQuery(next);
        setSelected(0);
      }
      setPosition(getPosition(target));
    },
    [enabled],
  );

  const suggestions = useMemo(() => {
    if (!query) return [];
    return getMatchingEmotes(emotes, query.text);
  }, [emotes, query]);

  useEffect(() => {
    const findEditor = (): void => {
      setEditor(document.querySelector<HTMLElement>('#chat-input-wrapper [contenteditable]'));
    };
    findEditor();
    const observer = new MutationObserver(findEditor);
    observer.observe(document.body, { childList: true, subtree: true });
    return (): void => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!editor) return;
    const update = (): void => refresh(editor);
    const updateSelection = (): void => {
      if (editor.contains(document.activeElement)) refresh(editor);
    };
    editor.addEventListener('input', update);
    editor.addEventListener('keyup', update);
    document.addEventListener('selectionchange', updateSelection);
    window.addEventListener('resize', update);
    return (): void => {
      editor.removeEventListener('input', update);
      editor.removeEventListener('keyup', update);
      document.removeEventListener('selectionchange', updateSelection);
      window.removeEventListener('resize', update);
    };
  }, [editor, refresh]);

  const queryActive = enabled && query !== null;
  useEffect(() => {
    if (!queryActive) return;
    const hidden = new Set<HTMLElement>();
    const hide = (): void => hideNativeSuggestions(hidden);
    const observer = new MutationObserver(hide);
    observer.observe(document.body, { childList: true, subtree: true });
    hide();

    return (): void => {
      observer.disconnect();
      hidden.forEach((element) => element.classList.remove('zenx-native-suggestions-hidden'));
    };
  }, [queryActive]);

  const select = useCallback(
    (emote: ChatEmote, restoreCapturedSelection = false): void => {
      if (!query) return;
      insertEditorEmote(emote, { replaceBefore: query.length, restoreCapturedSelection });
      queryRef.current = null;
      setQuery(null);
    },
    [query],
  );

  useEffect(() => {
    if (!editor || !enabled) return;
    const openWithTab = (event: KeyboardEvent): void => {
      if (
        event.key !== 'Tab' ||
        event.shiftKey ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.isComposing ||
        queryRef.current
      ) {
        return;
      }
      if (!(event.target instanceof Node) || (event.target !== editor && !editor.contains(event.target))) return;

      const text = editor.textContent ?? '';
      const beforeCaret = text.slice(0, getCaretOffset(editor));
      const commandQuery = getQuickCommandQuery(beforeCaret);
      if (commandQuery) {
        if (!prefixEditorQuery(commandQuery, '/')) return;
        consumeKeyboardEvent(event);
        return;
      }

      const quickQuery = getQuickEmoteQuery(beforeCaret);
      if (!quickQuery || !getMatchingEmotes(emotes, quickQuery).length) return;
      if (!prefixEditorQuery(quickQuery, ':')) return;

      consumeKeyboardEvent(event);
      const next = { text: quickQuery, length: quickQuery.length + 1 };
      queryRef.current = next;
      setQuery(next);
      setSelected(0);
      setPosition(getPosition(editor));
    };
    window.addEventListener('keydown', openWithTab, true);
    return (): void => window.removeEventListener('keydown', openWithTab, true);
  }, [editor, emotes, enabled]);

  useEffect(() => {
    if (!editor || !query || !suggestions.length) return;
    const handleKey = (event: KeyboardEvent): void => {
      if (!(event.target instanceof Node) || (event.target !== editor && !editor.contains(event.target))) return;
      if (isSuggestionArrow(event.key)) {
        const key = event.key;
        consumeKeyboardEvent(event);
        setSelected((index) => getSuggestionIndex(index, suggestions.length, key));
      } else if (event.key === 'Enter' || event.key === 'Tab') {
        consumeKeyboardEvent(event);
        select(suggestions[selected] ?? suggestions[0]);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        queryRef.current = null;
        setQuery(null);
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return (): void => window.removeEventListener('keydown', handleKey, true);
  }, [editor, query, select, selected, suggestions]);

  if (!enabled || !query || !suggestions.length) return null;

  return createPortal(
    <div className="zenx-emote-suggestions" style={position} aria-label="Emote suggestions">
      <div className="zenx-emote-suggestions-title">
        <span>Emotes matching :{query.text}</span>
      </div>
      <div className="zenx-emote-suggestions-list">
        {suggestions.map((emote, index) => (
          <button
            className={index === selected ? 'active' : undefined}
            key={`${emote.provider}-${emote.id}-${emote.name}`}
            onPointerDown={(event) => {
              event.preventDefault();
              captureEditorSelection();
            }}
            onClick={() => select(emote, true)}
          >
            <img src={emote.imageUrl} alt="" />
            <span className="zenx-emote-suggestion-name">{emote.name}</span>
            <small className={emote.provider}>{emote.provider === 'seventv' ? '7TV' : 'Kick'}</small>
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
