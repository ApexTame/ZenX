import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { captureEditorSelection, insertEditorEmote, prefixEditorQuery } from '~/modules/chat/emote-button/emoteEditor';
import { getMatchingEmotes, getQuickEmoteQuery, getSuggestionIndex } from '~/common/chat/emoteMenuModel';
import { getQuickCommandQuery } from '~/modules/chat/custom-commands/commandRegistry';
import type { SuggestionArrow } from '~/common/chat/emoteMenuModel';
import type { ChatEmote } from '~/types/emotes';
import { createActiveElementTracker, watchReactHost } from '~/composables/UseReactHook';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { NUKE_ENABLED } from '~/modules/chat/custom-commands/commands/nuke/settings';
import { getChatHostFiber, getChatSuggestionPanel } from '~/common/chat/chatHost';
import type { KickEditorElement } from '~/types/editor';

interface SuggestionQuery {
  text: string;
  offset: number;
}

function isSuggestionArrow(key: string): key is SuggestionArrow {
  return key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown';
}

function consumeKeyboardEvent(event: KeyboardEvent): void {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
}

function getCaretOffset(editor: HTMLElement, text: string): number {
  const selection = (editor.ownerDocument.defaultView ?? window).getSelection();
  if (!selection?.rangeCount) return text.length;
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.endContainer)) return text.length;
  // Common single-text-node Lexical state: avoid Range cloning and subtree serialization on every keystroke.
  if (range.endContainer.nodeType === Node.TEXT_NODE && range.endContainer.textContent === text) {
    return range.endOffset;
  }

  const beforeCaret = range.cloneRange();
  beforeCaret.selectNodeContents(editor);
  beforeCaret.setEnd(range.endContainer, range.endOffset);
  return beforeCaret.toString().length;
}

function readQuery(editor: HTMLElement): SuggestionQuery | null {
  const text = editor.textContent ?? '';
  if (!text.includes(':')) return null;
  const beforeCaret = text.slice(0, getCaretOffset(editor, text));
  const match = beforeCaret.match(/(?:^|\s):([\w-]{1,40})$/u);
  const query = match?.[1];
  return query ? { text: query, offset: beforeCaret.length } : null;
}

function revealSelection(popup: HTMLElement): void {
  const list = popup.querySelector<HTMLElement>('.zenx-autocomplete-list');
  if (!list || list.scrollHeight <= list.clientHeight) return;
  const button = list.querySelector('button.active');
  if (!button) return;
  const viewport = list.getBoundingClientRect();
  const item = button.getBoundingClientRect();
  if (item.top < viewport.top) list.scrollTop += item.top - viewport.top;
  else if (item.bottom > viewport.bottom) list.scrollTop += item.bottom - viewport.bottom;
}

function applyPosition(
  popup: HTMLElement,
  chat: HTMLElement,
  wrapper: HTMLElement,
): { inputBounds: DOMRect; chatBounds: DOMRect } {
  const ownerWindow = wrapper.ownerDocument.defaultView ?? window;
  const inputBounds = wrapper.getBoundingClientRect();
  const chatBounds = chat === wrapper ? inputBounds : chat.getBoundingClientRect();
  const left = Math.max(6, chatBounds.left + 6);
  const right = Math.min(ownerWindow.innerWidth - 6, chatBounds.right - 6);

  popup.style.left = `${left}px`;
  popup.style.width = `${right - left}px`;
  popup.style.bottom = `${ownerWindow.innerHeight - inputBounds.top + 7}px`;
  popup.style.maxHeight = `${Math.max(0, inputBounds.top - 7 - 6)}px`;
  return { inputBounds, chatBounds };
}

function observePopupAnchor(
  popup: HTMLElement,
  editor: HTMLElement,
  wrapper: HTMLElement,
  getPopup: () => HTMLElement | null,
): { schedule: () => void; stop: () => void } {
  const host = getChatHostFiber(editor)?.stateNode;
  const chat = host instanceof HTMLElement ? host : wrapper;
  const observedChat = chat !== wrapper ? chat : null;
  const ownerDocument = editor.ownerDocument;
  const ownerWindow = ownerDocument.defaultView ?? window;
  const { inputBounds, chatBounds } = applyPosition(popup, chat, wrapper);

  let frame = 0;
  const schedule = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const currentPopup = getPopup();
      if (!editor.isConnected || !currentPopup) return;
      applyPosition(currentPopup, chat.isConnected ? chat : wrapper, wrapper);
      revealSelection(currentPopup);
    });
  };

  const initialSizes = new Map<Element, { width: number; height: number }>([
    [wrapper, { width: inputBounds.width, height: inputBounds.height }],
  ]);
  if (observedChat) initialSizes.set(observedChat, { width: chatBounds.width, height: chatBounds.height });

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
    if (changed) schedule();
  });
  resizeObserver.observe(wrapper, { box: 'border-box' });
  if (observedChat) resizeObserver.observe(observedChat, { box: 'border-box' });

  const layoutObserver = new MutationObserver(schedule);
  if (ownerDocument.documentElement) {
    layoutObserver.observe(ownerDocument.documentElement, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-zenx-chat-left', 'data-theatre'],
    });
  }

  const onScroll = (event: Event): void => {
    const target = event.target;
    if (target instanceof Node && getPopup()?.contains(target)) return;
    if (target instanceof Element && !target.contains(wrapper)) return;
    schedule();
  };
  ownerDocument.addEventListener('scroll', onScroll, { capture: true, passive: true });
  ownerWindow.addEventListener('resize', schedule);

  return {
    schedule,
    stop(): void {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      resizeObserver.disconnect();
      layoutObserver.disconnect();
      ownerDocument.removeEventListener('scroll', onScroll, true);
      ownerWindow.removeEventListener('resize', schedule);
    },
  };
}

export function useEmoteSuggestions(emotes: ChatEmote[], enabled: boolean, wrapper: HTMLElement) {
  const emoteTabCompletion = useToggleSetting('emote-tab-completion', true);
  const actionCommand = useToggleSetting(NUKE_ENABLED);
  const [editor, setEditor] = useState<KickEditorElement | null>(null);
  const [query, setQuery] = useState<SuggestionQuery | null>(null);
  const [selected, setSelected] = useState(0);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const queryRef = useRef<SuggestionQuery | null>(null);
  const schedulePositionRef = useRef<(() => void) | null>(null);
  const positionedOpenRef = useRef(false);
  const activeQuery = enabled && editor ? query : null;
  const queryText = activeQuery?.text ?? '';

  const suggestions = useMemo(() => (queryText ? getMatchingEmotes(emotes, queryText) : []), [emotes, queryText]);
  const hasSuggestions = suggestions.length > 0;

  const updateQuery = useCallback((next: SuggestionQuery | null): void => {
    queryRef.current = next;
    setQuery(next);
  }, []);

  const refresh = useCallback(
    (target: HTMLElement): void => {
      const previous = queryRef.current;
      const next = enabled ? readQuery(target) : null;
      const queryChanged = next?.text !== previous?.text || next?.offset !== previous?.offset;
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
      insertEditorEmote(emote, { input: editor, replaceBefore: activeQuery.text.length + 1, restoreCapturedSelection });
      updateQuery(null);
    },
    [activeQuery, editor, updateQuery],
  );

  const onEditorChange = useEffectEvent((nextEditor: KickEditorElement | null): void => {
    setEditor(nextEditor);
    updateQuery(null);
    setSelected(0);
    const activeElement = nextEditor?.ownerDocument.activeElement;
    if (nextEditor && activeElement && nextEditor.contains(activeElement)) {
      refresh(nextEditor);
    }
  });

  useEffect(() => {
    const tracker = createActiveElementTracker<KickEditorElement>(onEditorChange);
    const stop = watchReactHost(
      (props, fiber) =>
        props.contentEditable === true && fiber.stateNode instanceof HTMLElement && wrapper.contains(fiber.stateNode),
      (input) => tracker.attach(input as KickEditorElement),
      { document: wrapper.ownerDocument, testId: 'chat-input' },
    );
    return (): void => {
      tracker.dispose();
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

  // Measure synchronously before first paint when the popup opens, then share one frame across layout, resize, scroll, and query updates.
  useLayoutEffect(() => {
    if (!editor || !hasSuggestions || !popupRef.current) return;
    const anchor = observePopupAnchor(popupRef.current, editor, wrapper, () => popupRef.current);
    schedulePositionRef.current = anchor.schedule;
    return (): void => {
      schedulePositionRef.current = null;
      anchor.stop();
    };
  }, [editor, hasSuggestions, wrapper]);

  useLayoutEffect(() => {
    if (popupRef.current) revealSelection(popupRef.current);
  }, [selected, suggestions]);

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
    schedulePositionRef.current?.();
  }, [editor, hasSuggestions, queryText]);

  useEffect(() => {
    if (!enabled || !editor) return;
    return watchReactHost(
      (_props, fiber) => Boolean(getChatSuggestionPanel(fiber, wrapper, 'emote')),
      (panel) => {
        panel.classList.add('zenx-autocomplete-hide-native');
        return (): void => panel.classList.remove('zenx-autocomplete-hide-native');
      },
      { document: wrapper.ownerDocument, id: 'chat-emote-suggestion-panel' },
    );
  }, [editor, enabled, wrapper]);

  const handleKeyDown = useEffectEvent((event: KeyboardEvent): void => {
    if (event.isComposing || !editor || !(event.target instanceof Node) || !editor.contains(event.target)) return;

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
        // Keep the last observed query so keyup and selectionchange cannot reopen it at the same caret.
        setQuery(null);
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
      activeQuery
    ) {
      return;
    }

    const text = editor.textContent ?? '';
    const beforeCaret = text.slice(0, getCaretOffset(editor, text));
    const quickQuery = emoteTabCompletion ? getQuickEmoteQuery(beforeCaret) : null;
    if (quickQuery && getMatchingEmotes(emotes, quickQuery).length) {
      if (!prefixEditorQuery(quickQuery, ':', editor)) return;
      consumeKeyboardEvent(event);
      updateQuery({ text: quickQuery, offset: beforeCaret.length + 1 });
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
