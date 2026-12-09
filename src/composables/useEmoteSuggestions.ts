import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { captureEditorSelection, insertEditorEmote, prefixEditorQuery } from '~/modules/chat/emote-button/emoteEditor';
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
  if (!text.includes(':')) return null;
  const beforeCaret = text.slice(0, getCaretOffset(editor));
  const match = beforeCaret.match(/(?:^|\s):([\w-]{1,40})$/u);
  const query = match?.[1];
  return query ? { text: query, length: query.length + 1 } : null;
}

function getPosition(editor: HTMLElement, wrapper: HTMLElement): React.CSSProperties {
  const host = getChatHostFiber(editor)?.stateNode;
  const chat = host instanceof HTMLElement ? host : wrapper;
  const inputBounds = wrapper.getBoundingClientRect();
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

  const updateQuery = useCallback((next: SuggestionQuery | null): void => {
    queryRef.current = next;
    setQuery(next);
  }, []);

  const syncPosition = useCallback(
    (target: HTMLElement): void => {
      const bounds = getPosition(target, wrapper);
      setPosition((current) =>
        current.left === bounds.left && current.width === bounds.width && current.bottom === bounds.bottom
          ? current
          : bounds,
      );
    },
    [wrapper],
  );

  const refresh = useCallback(
    (target: HTMLElement, forcePosition = false): void => {
      const previous = queryRef.current;
      const next = enabled ? readQuery(target) : null;
      if (next?.text !== previous?.text || next?.length !== previous?.length) {
        updateQuery(next);
        setSelected(0);
      }
      if (next && (!previous || forcePosition)) {
        syncPosition(target);
      }
    },
    [enabled, syncPosition, updateQuery],
  );

  const suggestions = useMemo(() => (query ? getMatchingEmotes(emotes, query.text) : []), [emotes, query]);

  const select = useCallback(
    (emote: ChatEmote, restoreCapturedSelection = false): void => {
      if (!query) return;
      insertEditorEmote(emote, { input: editor, replaceBefore: query.length, restoreCapturedSelection });
      updateQuery(null);
    },
    [editor, query, updateQuery],
  );

  useEffect(
    () =>
      watchReactHost(
        (props, fiber) =>
          props.contentEditable === true && fiber.stateNode instanceof HTMLElement && wrapper.contains(fiber.stateNode),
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
    const updateResize = (): void => refresh(editor, true);
    const updateSelection = (): void => {
      if (editor.contains(document.activeElement)) refresh(editor);
    };
    editor.addEventListener('input', update);
    editor.addEventListener('keyup', update);
    document.addEventListener('selectionchange', updateSelection);
    window.addEventListener('resize', updateResize);
    return (): void => {
      editor.removeEventListener('input', update);
      editor.removeEventListener('keyup', update);
      document.removeEventListener('selectionchange', updateSelection);
      window.removeEventListener('resize', updateResize);
    };
  }, [editor, refresh]);

  const hasQuery = Boolean(query);

  // Keep the open suggestion popup aligned when multi-line typing grows the editor or chat resizes.
  useEffect(() => {
    if (!editor || !hasQuery) return;
    const host = getChatHostFiber(editor)?.stateNode;
    const chat = host instanceof HTMLElement && host !== wrapper ? host : null;
    let frame = 0;
    const schedulePosition = (): void => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        syncPosition(editor);
      });
    };
    const observer = new ResizeObserver(schedulePosition);
    observer.observe(wrapper);
    if (chat) observer.observe(chat);
    return (): void => {
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [editor, hasQuery, syncPosition, wrapper]);

  useEffect(() => {
    if (!enabled) return;
    return watchReactHost(
      (props, fiber) =>
        props.id === 'chat-emote-suggestion-panel' && Boolean(getChatSuggestionPanel(fiber, wrapper, 'emote')),
      (panel) => {
        panel.classList.add('zenx-autocomplete-hide-native');
        return (): void => panel.classList.remove('zenx-autocomplete-hide-native');
      },
      wrapper.ownerDocument,
    );
  }, [enabled, wrapper]);

  const handleKeyDown = useEffectEvent((event: KeyboardEvent): void => {
    if (!editor || !(event.target instanceof Node) || (event.target !== editor && !editor.contains(event.target))) {
      return;
    }

    if (query && suggestions.length) {
      if (isSuggestionArrow(event.key)) {
        consumeKeyboardEvent(event);
        const key = event.key;
        setSelected((index) => getSuggestionIndex(index, suggestions.length, key));
      } else if (event.key === 'Enter' || event.key === 'Tab') {
        consumeKeyboardEvent(event);
        select(suggestions[selected] ?? suggestions[0]);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        updateQuery(null);
      }
      return;
    }

    if (
      !enabled ||
      event.key !== 'Tab' ||
      event.shiftKey ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.isComposing ||
      query
    ) {
      return;
    }

    const text = editor.textContent ?? '';
    const beforeCaret = text.slice(0, getCaretOffset(editor));
    const quickQuery = emoteTabCompletion ? getQuickEmoteQuery(beforeCaret) : null;
    if (quickQuery && getMatchingEmotes(emotes, quickQuery).length) {
      if (!prefixEditorQuery(quickQuery, ':', editor)) return;
      consumeKeyboardEvent(event);
      updateQuery({ text: quickQuery, length: quickQuery.length + 1 });
      setSelected(0);
      setPosition(getPosition(editor, wrapper));
      return;
    }

    const commandQuery = getQuickCommandQuery(beforeCaret, actionCommand);
    if (!commandQuery || !prefixEditorQuery(commandQuery, '/', editor)) return;
    consumeKeyboardEvent(event);
  });

  useEffect(() => {
    if (!editor) return;
    window.addEventListener('keydown', handleKeyDown, true);
    return (): void => window.removeEventListener('keydown', handleKeyDown, true);
  }, [editor]);

  return {
    query,
    suggestions,
    selected,
    position,
    select,
    captureSelection: (): void => captureEditorSelection(editor),
  };
}
