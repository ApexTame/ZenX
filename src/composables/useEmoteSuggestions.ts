import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  captureEditorSelection,
  getEmoteInput,
  insertEditorEmote,
  prefixEditorQuery,
} from '~/modules/chat/emote-button/emoteEditor';
import { getMatchingEmotes, getQuickEmoteQuery, getSuggestionIndex } from '~/common/chat/emoteMenuModel';
import { getQuickCommandQuery } from '~/modules/chat/custom-commands/commandRegistry';
import type { SuggestionArrow } from '~/common/chat/emoteMenuModel';
import type { ChatEmote } from '~/types/emotes';

import { watchReactHost } from '~/composables/UseReactHook';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { NUKE_ENABLED } from '~/modules/chat/custom-commands/commands/nuke/settings';
import { getChatHostFiber, getChatSuggestionPanel } from '~/common/chat/chatHost';
import type { KickEditorElement } from '~/types/editor';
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

function getPosition(editor: HTMLElement, wrapper: HTMLElement): React.CSSProperties {
  const input = wrapper;
  const host = getChatHostFiber(editor)?.stateNode;
  const chat = host instanceof HTMLElement ? host : input;
  const inputBounds = input.getBoundingClientRect();
  const chatBounds = chat.getBoundingClientRect();
  const left = Math.max(6, chatBounds.left + 6);
  const right = Math.min(window.innerWidth - 6, chatBounds.right - 6);

  return { left, width: right - left, bottom: window.innerHeight - inputBounds.top + 7 };
}

export function useEmoteSuggestions(emotes: ChatEmote[], enabled: boolean, wrapper: HTMLElement) {
  const emoteTabCompletion = useToggleSetting('emote-tab-completion', true);
  const actionCommand = useToggleSetting(NUKE_ENABLED);
  const [editor, setEditor] = useState<KickEditorElement | null>(null);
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
      if (next) {
        const bounds = getPosition(target, wrapper);
        setPosition((current) =>
          current.left === bounds.left && current.width === bounds.width && current.bottom === bounds.bottom
            ? current
            : bounds,
        );
      }
    },
    [enabled, wrapper],
  );

  const suggestions = useMemo(() => {
    if (!query) return [];
    return getMatchingEmotes(emotes, query.text);
  }, [emotes, query]);

  useEffect(
    () =>
      watchReactHost(
        (props, fiber) => props.contentEditable === true && fiber.stateNode === getEmoteInput(wrapper),
        (input) => {
          setEditor(input as KickEditorElement);
          return (): void => setEditor(null);
        },
        wrapper.ownerDocument,
      ),
    [wrapper],
  );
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
    return watchReactHost(
      (props, fiber) =>
        props.id === 'chat-emote-suggestion-panel' && Boolean(getChatSuggestionPanel(fiber, wrapper, 'emote')),
      (panel) => {
        panel.classList.add('zenx-native-suggestions-hidden');
        return (): void => panel.classList.remove('zenx-native-suggestions-hidden');
      },
      wrapper.ownerDocument,
    );
  }, [queryActive, wrapper]);
  const select = useCallback(
    (emote: ChatEmote, restoreCapturedSelection = false): void => {
      if (!query) return;
      insertEditorEmote(emote, { input: editor, replaceBefore: query.length, restoreCapturedSelection });
      queryRef.current = null;
      setQuery(null);
    },
    [editor, query],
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
      const quickQuery = emoteTabCompletion ? getQuickEmoteQuery(beforeCaret) : null;
      if (quickQuery && getMatchingEmotes(emotes, quickQuery).length) {
        if (!prefixEditorQuery(quickQuery, ':', editor)) return;
        consumeKeyboardEvent(event);
        const next = { text: quickQuery, length: quickQuery.length + 1 };
        queryRef.current = next;
        setQuery(next);
        setSelected(0);
        setPosition(getPosition(editor, wrapper));
        return;
      }

      const commandQuery = getQuickCommandQuery(beforeCaret, actionCommand);
      if (!commandQuery || !prefixEditorQuery(commandQuery, '/', editor)) return;
      consumeKeyboardEvent(event);
    };
    window.addEventListener('keydown', openWithTab, true);
    return (): void => window.removeEventListener('keydown', openWithTab, true);
  }, [actionCommand, editor, emotes, enabled, emoteTabCompletion, wrapper]);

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

  return {
    query,
    suggestions,
    selected,
    position,
    select,
    captureSelection: (): void => captureEditorSelection(editor),
  };
}
