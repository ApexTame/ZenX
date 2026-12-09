import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  const selection = (editor.ownerDocument.defaultView ?? window).getSelection();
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

function applyPosition(
  popup: HTMLElement,
  editor: HTMLElement,
  wrapper: HTMLElement,
): { inputBounds: DOMRect; chatBounds: DOMRect } {
  const host = getChatHostFiber(editor)?.stateNode;
  const chat = host instanceof HTMLElement ? host : wrapper;
  const ownerWindow = wrapper.ownerDocument.defaultView ?? window;
  const inputBounds = wrapper.getBoundingClientRect();
  const chatBounds = chat.getBoundingClientRect();
  const left = Math.max(6, chatBounds.left + 6);
  const right = Math.min(ownerWindow.innerWidth - 6, chatBounds.right - 6);

  popup.style.left = `${left}px`;
  popup.style.width = `${right - left}px`;
  popup.style.bottom = `${ownerWindow.innerHeight - inputBounds.top + 7}px`;
  return { inputBounds, chatBounds };
}

export function useEmoteSuggestions(emotes: ChatEmote[], enabled: boolean, wrapper: HTMLElement) {
  const emoteTabCompletion = useToggleSetting('emote-tab-completion', true);
  const actionCommand = useToggleSetting(NUKE_ENABLED);
  const [editor, setEditor] = useState<KickEditorElement | null>(null);
  const [query, setQuery] = useState<SuggestionQuery | null>(null);
  const [selected, setSelected] = useState(0);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const activeEditorRef = useRef<KickEditorElement | null>(null);
  const queryRef = useRef<SuggestionQuery | null>(null);
  const positionFrameRef = useRef(0);
  const positionedOpenRef = useRef(false);
  const activeQuery = enabled && editor ? query : null;
  const queryText = activeQuery?.text ?? '';

  const suggestions = useMemo(() => (queryText ? getMatchingEmotes(emotes, queryText) : []), [emotes, queryText]);
  const hasSuggestions = suggestions.length > 0;

  const schedulePosition = useCallback((): void => {
    if (positionFrameRef.current) return;
    positionFrameRef.current = requestAnimationFrame(() => {
      positionFrameRef.current = 0;
      const activeEditor = activeEditorRef.current;
      const popup = popupRef.current;
      if (activeEditor?.isConnected && popup) applyPosition(popup, activeEditor, wrapper);
    });
  }, [wrapper]);

  const cancelPosition = useCallback((): void => {
    if (!positionFrameRef.current) return;
    cancelAnimationFrame(positionFrameRef.current);
    positionFrameRef.current = 0;
  }, []);

  const updateQuery = useCallback((next: SuggestionQuery | null): void => {
    queryRef.current = next;
    setQuery(next);
  }, []);

  const refresh = useCallback(
    (target: HTMLElement): void => {
      const previous = queryRef.current;
      const next = enabled ? readQuery(target) : null;
      const queryChanged = next?.text !== previous?.text || next?.length !== previous?.length;
      if (queryChanged) {
        updateQuery(next);
        setSelected(0);
      }
    },
    [enabled, updateQuery],
  );

  const select = useCallback(
    (emote: ChatEmote, restoreCapturedSelection = false): void => {
      if (!activeQuery) return;
      insertEditorEmote(emote, { input: editor, replaceBefore: activeQuery.length, restoreCapturedSelection });
      updateQuery(null);
    },
    [activeQuery, editor, updateQuery],
  );

  const onEditorAttach = useEffectEvent((nextEditor: KickEditorElement): void => {
    activeEditorRef.current = nextEditor;
    setEditor(nextEditor);
    const activeElement = nextEditor.ownerDocument.activeElement;
    if (activeElement && nextEditor.contains(activeElement)) {
      refresh(nextEditor);
    } else {
      updateQuery(null);
      setSelected(0);
    }
  });

  const onEditorDetach = useEffectEvent((departing: KickEditorElement): void => {
    if (activeEditorRef.current !== departing) return;
    activeEditorRef.current = null;
    setEditor(null);
    updateQuery(null);
    setSelected(0);
  });

  useEffect(() => {
    let active = true;
    const matchedEditors = new Set<KickEditorElement>();
    const stop = watchReactHost(
      (props, fiber) =>
        props['data-testid'] === 'chat-input' &&
        props.contentEditable === true &&
        fiber.stateNode instanceof HTMLElement &&
        wrapper.contains(fiber.stateNode),
      (input) => {
        const nextEditor = input as KickEditorElement;
        matchedEditors.add(nextEditor);
        onEditorAttach(nextEditor);
        return (): void => {
          matchedEditors.delete(nextEditor);
          if (activeEditorRef.current !== nextEditor) return;
          const surviving = active ? ([...matchedEditors].at(-1) ?? null) : null;
          if (surviving) onEditorAttach(surviving);
          else onEditorDetach(nextEditor);
        };
      },
      wrapper.ownerDocument,
    );
    return (): void => {
      active = false;
      stop();
    };
  }, [wrapper]);

  useEffect(() => {
    if (!editor) return;
    const update = (): void => refresh(editor);
    const ownerDocument = editor.ownerDocument;
    const updateSelection = (): void => {
      if (editor.contains(ownerDocument.activeElement)) refresh(editor);
    };
    editor.addEventListener('focus', update);
    editor.addEventListener('input', update);
    editor.addEventListener('keyup', update);
    ownerDocument.addEventListener('selectionchange', updateSelection);
    return (): void => {
      editor.removeEventListener('focus', update);
      editor.removeEventListener('input', update);
      editor.removeEventListener('keyup', update);
      ownerDocument.removeEventListener('selectionchange', updateSelection);
    };
  }, [editor, refresh]);

  // Measure synchronously before first paint when the popup opens, then share one frame across layout, resize, and query updates.
  useLayoutEffect(() => {
    if (!editor || !hasSuggestions) return;
    const popup = popupRef.current;
    if (!popup) return;
    cancelPosition();
    const { inputBounds, chatBounds } = applyPosition(popup, editor, wrapper);
    const host = getChatHostFiber(editor)?.stateNode;
    const chat = host instanceof HTMLElement && host !== wrapper ? host : null;
    const ownerDocument = editor.ownerDocument;
    const ownerWindow = ownerDocument.defaultView ?? window;
    const initialSizes = new Map<Element, { width: number; height: number }>([
      [wrapper, { width: inputBounds.width, height: inputBounds.height }],
    ]);
    if (chat) initialSizes.set(chat, { width: chatBounds.width, height: chatBounds.height });
    const resizeObserver = new ResizeObserver((entries) => {
      let changed = false;
      for (const entry of entries) {
        const initial = initialSizes.get(entry.target);
        if (!initial) {
          changed = true;
          continue;
        }
        initialSizes.delete(entry.target);
        const box = entry.borderBoxSize?.[0];
        const width = box ? box.inlineSize : entry.contentRect.width;
        const height = box ? box.blockSize : entry.contentRect.height;
        if (Math.abs(width - initial.width) > 0.5 || Math.abs(height - initial.height) > 0.5) {
          changed = true;
        }
      }
      if (changed) schedulePosition();
    });
    resizeObserver.observe(wrapper, { box: 'border-box' });
    if (chat) resizeObserver.observe(chat, { box: 'border-box' });
    const layoutObserver = new MutationObserver(schedulePosition);
    if (ownerDocument.documentElement) {
      layoutObserver.observe(ownerDocument.documentElement, {
        subtree: true,
        attributes: true,
        attributeFilter: ['data-zenx-chat-left', 'data-theatre'],
      });
    }
    const onScroll = (event: Event): void => {
      const target = event.target;
      if (target instanceof Node && popupRef.current?.contains(target)) return;
      if (target instanceof Element && !target.contains(wrapper)) return;
      schedulePosition();
    };
    ownerDocument.addEventListener('scroll', onScroll, { capture: true, passive: true });
    ownerWindow.addEventListener('resize', schedulePosition);
    return (): void => {
      cancelPosition();
      resizeObserver.disconnect();
      layoutObserver.disconnect();
      ownerDocument.removeEventListener('scroll', onScroll, true);
      ownerWindow.removeEventListener('resize', schedulePosition);
    };
  }, [cancelPosition, editor, hasSuggestions, schedulePosition, wrapper]);

  // Share the single pending frame when an already-open query changes, skipping the initial open already measured above.
  useEffect(() => {
    if (!editor || !hasSuggestions) {
      positionedOpenRef.current = false;
      return;
    }
    if (!positionedOpenRef.current) {
      positionedOpenRef.current = true;
      return;
    }
    schedulePosition();
  }, [editor, hasSuggestions, queryText, schedulePosition]);

  useEffect(() => {
    if (!enabled || !editor) return;
    return watchReactHost(
      (props, fiber) =>
        props.id === 'chat-emote-suggestion-panel' && Boolean(getChatSuggestionPanel(fiber, wrapper, 'emote')),
      (panel) => {
        panel.classList.add('zenx-autocomplete-hide-native');
        return (): void => panel.classList.remove('zenx-autocomplete-hide-native');
      },
      wrapper.ownerDocument,
    );
  }, [editor, enabled, wrapper]);

  const handleKeyDown = useEffectEvent((event: KeyboardEvent): void => {
    if (!editor || !(event.target instanceof Node) || (event.target !== editor && !editor.contains(event.target))) {
      return;
    }

    if (activeQuery && suggestions.length) {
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
      activeQuery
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
      return;
    }

    const commandQuery = getQuickCommandQuery(beforeCaret, actionCommand);
    if (!commandQuery || !prefixEditorQuery(commandQuery, '/', editor)) return;
    consumeKeyboardEvent(event);
  });

  useEffect(() => {
    if (!editor) return;
    const ownerWindow = editor.ownerDocument.defaultView ?? window;
    ownerWindow.addEventListener('keydown', handleKeyDown, true);
    return (): void => ownerWindow.removeEventListener('keydown', handleKeyDown, true);
  }, [editor]);

  return {
    query: activeQuery,
    suggestions,
    selected,
    popupRef,
    select,
    captureSelection: (): void => captureEditorSelection(editor),
  };
}
