import { useChatContext } from '~/app/chat/ChatContext';
import { createChatCatchUp } from '~/composables/chat/chatCatchUp';
import type { ChatFeedItem } from '~/types/events';
import type { UIEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

const UserScrollWindowMs = 400;
const ScrollUpKeys = new Set(['ArrowUp', 'PageUp', 'Home']);

function getChatItemKey(item: ChatFeedItem): string {
  return `${item.kind}-${item.id}`;
}

function isChatAtBottom(scroller: HTMLElement): boolean {
  return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 1;
}

function getPausedChat(
  items: ChatFeedItem[],
  paused: ChatFeedItem[] | null,
): { visible: ChatFeedItem[]; pending: number } {
  if (!paused) return { visible: items, pending: 0 };
  const lastPaused = paused.at(-1);
  if (!lastPaused) return { visible: paused, pending: items.length };

  let lastIndex = -1;
  for (let index = items.length - 1; index >= 0; index--) {
    const candidate = items[index]!;
    if (candidate.id === lastPaused.id && candidate.kind === lastPaused.kind) {
      lastIndex = index;
      break;
    }
  }

  // Fast path: new messages appended after lastPaused without mutating or prepending earlier items.
  if (lastIndex >= 0 && lastIndex + 1 <= paused.length) {
    let sameOverlap = true;
    for (let offset = 0; offset <= lastIndex; offset++) {
      if (items[lastIndex - offset] !== paused[paused.length - 1 - offset]) {
        sameOverlap = false;
        break;
      }
    }
    if (sameOverlap) {
      return { visible: paused, pending: items.length - lastIndex - 1 };
    }
  }

  const current = new Map(items.map((item) => [getChatItemKey(item), item]));
  let visible: ChatFeedItem[];
  let pending: number;
  if (lastIndex >= 0) {
    const retained = paused.filter((item) => !current.has(getChatItemKey(item)));
    visible = [...retained, ...items.slice(0, lastIndex + 1)];
    pending = items.length - lastIndex - 1;
  } else {
    visible = paused.map((item) => current.get(getChatItemKey(item)) ?? item);
    const pausedKeys = new Set(paused.map(getChatItemKey));
    pending = items.filter((item) => !pausedKeys.has(getChatItemKey(item))).length;
  }
  const unchanged = visible.length === paused.length && visible.every((item, index) => item === paused[index]);
  return { visible: unchanged ? paused : visible, pending };
}

interface ChatScrollState {
  items: ChatFeedItem[];
  paused: boolean;
  pauseId: number;
  pausedScrollTop: number;
  pendingCount: number;
  scroller: React.RefObject<HTMLDivElement | null>;
  listRef: React.RefObject<HTMLDivElement | null>;
  onScroll: (event: UIEvent<HTMLDivElement>) => void;
  onScrollbarDragChange: (dragging: boolean) => void;
  resume: () => void;
}

export function useChatScroll(
  items: ChatFeedItem[],
  onLoadPrevious?: () => Promise<void>,
  catchUpDuration = 0,
  replayVideo: HTMLVideoElement | null = null,
): ChatScrollState {
  const { timeline } = useChatContext();
  const scroller = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const catchUp = useRef<ReturnType<typeof createChatCatchUp> | null>(null);
  const durationRef = useRef(catchUpDuration);
  const userScrollUntil = useRef(0);
  const scrollbarDragging = useRef(false);
  const touchActive = useRef(false);
  const loadingPrevious = useRef(false);
  const seeking = useRef(false);
  const snapAfterSeek = useRef(false);
  const prependAnchor = useRef<{ firstKey: string; height: number; top: number } | null>(null);
  const pauseSequence = useRef(0);
  const [pausedState, setPausedState] = useState<{ id: number; items: ChatFeedItem[]; scrollTop: number } | null>(null);
  const pausedItems = pausedState?.items ?? null;
  const itemsRef = useRef(items);
  const pausedRef = useRef(pausedItems);
  const onLoadPreviousRef = useRef(onLoadPrevious);

  useLayoutEffect(() => {
    durationRef.current = catchUpDuration;
    itemsRef.current = items;
    pausedRef.current = pausedItems;
    onLoadPreviousRef.current = onLoadPrevious;
  });

  const { visible: visibleItems, pending: pendingCount } = useMemo(
    () => getPausedChat(items, pausedItems),
    [items, pausedItems],
  );
  // The paused view ends at its original last row. Keep any newly loaded prefix as the timeline rolls forward.
  if (onLoadPrevious && pausedState && visibleItems.length > pausedState.items.length) {
    setPausedState({ ...pausedState, items: visibleItems });
  }

  const maybeLoadPrevious = useCallback((element: HTMLElement): void => {
    const loadPrevious = onLoadPreviousRef.current;
    if (element.scrollTop > 48 || !loadPrevious || loadingPrevious.current) return;
    loadingPrevious.current = true;
    const first = (pausedRef.current ?? itemsRef.current)[0];
    prependAnchor.current = first
      ? {
          firstKey: getChatItemKey(first),
          height: element.scrollHeight,
          top: element.scrollTop,
        }
      : null;
    loadPrevious().finally(() => {
      loadingPrevious.current = false;
    });
  }, []);

  const resume = useCallback((): void => {
    prependAnchor.current = null;
    pausedRef.current = null;
    scrollbarDragging.current = false;
    catchUp.current?.stop();
    setPausedState(null);
  }, []);

  useEffect(
    () =>
      timeline.subscribeModeration((action) => {
        if (action.kind === 'clear' && !action.prevented) resume();
      }),
    [resume, timeline],
  );

  const pause = useCallback((element: HTMLElement): void => {
    if (pausedRef.current || seeking.current || element.scrollHeight <= element.clientHeight) return;
    catchUp.current?.stop();
    pausedRef.current = itemsRef.current;
    setPausedState({ id: ++pauseSequence.current, items: itemsRef.current, scrollTop: element.scrollTop });
  }, []);

  const follow = useCallback((): void => {
    if (pausedRef.current || scrollbarDragging.current || touchActive.current) return;
    catchUp.current?.follow(listRef.current, seeking.current || snapAfterSeek.current ? 0 : durationRef.current);
  }, []);

  const finishGesture = useCallback(
    (element: HTMLElement): void => {
      userScrollUntil.current = performance.now() + UserScrollWindowMs;
      if (isChatAtBottom(element) && pausedRef.current) resume();
      else if (element.scrollTop < (catchUp.current?.getExpectedTop() ?? 0) - 1) pause(element);
      else follow();
    },
    [follow, pause, resume],
  );

  const onScrollbarDragChange = useCallback(
    (dragging: boolean): void => {
      scrollbarDragging.current = dragging;
      userScrollUntil.current = performance.now() + UserScrollWindowMs;
      const element = scroller.current;
      if (!element) return;
      if (dragging) catchUp.current?.stop();
      else finishGesture(element);
    },
    [finishGesture],
  );

  const onScroll = useCallback(
    (event: UIEvent<HTMLDivElement>): void => {
      const element = event.currentTarget;
      if (seeking.current || !element.isConnected || !element.clientHeight) return;
      if (pausedRef.current) {
        if (isChatAtBottom(element) && !scrollbarDragging.current) resume();
        else maybeLoadPrevious(element);
        return;
      }

      const drift = element.scrollTop - (catchUp.current?.getExpectedTop() ?? 0);
      if (Math.abs(drift) <= 1) return;
      const userScrolling =
        scrollbarDragging.current || touchActive.current || performance.now() < userScrollUntil.current;
      if (userScrolling && drift < 0) {
        pause(element);
        maybeLoadPrevious(element);
      } else if (!userScrolling && !isChatAtBottom(element)) {
        follow();
      }
    },
    [follow, maybeLoadPrevious, pause, resume],
  );

  // Track real user scroll gestures so async layout/programmatic scrolls never falsely pause auto-scroll.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;

    const ownerWindow = element.ownerDocument.defaultView ?? window;
    const extendUserScroll = (): void => {
      userScrollUntil.current = performance.now() + UserScrollWindowMs;
    };

    const onWheel = (event: WheelEvent): void => {
      if (event.deltaY >= 0 || event.ctrlKey || element.scrollTop <= 0) return;
      extendUserScroll();
      pause(element);
    };

    const onPointerDown = (event: PointerEvent): void => {
      // Clicking the scrollbar track/thumb targets the scroller itself rather than a message descendant.
      if (event.pointerType === 'touch' || (event.target !== element && event.button !== 1)) return;
      scrollbarDragging.current = true;
      extendUserScroll();
      catchUp.current?.stop();
    };

    const onPointerEnd = (): void => {
      if (!scrollbarDragging.current) return;
      scrollbarDragging.current = false;
      finishGesture(element);
    };

    // Native scrollbar drags can swallow pointerup in Chromium/Firefox; clear the flag once no buttons are held.
    const onPointerMove = (event: PointerEvent): void => {
      if (event.buttons === 0) onPointerEnd();
    };

    const onTouchMove = (): void => {
      touchActive.current = true;
      extendUserScroll();
      catchUp.current?.stop();
    };

    const onTouchEnd = (): void => {
      if (!touchActive.current) return;
      touchActive.current = false;
      finishGesture(element);
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (!ScrollUpKeys.has(event.key) && !(event.key === ' ' && event.shiftKey)) return;
      extendUserScroll();
      if (element.scrollTop > 0) pause(element);
    };

    element.addEventListener('wheel', onWheel, { passive: true });
    element.addEventListener('pointerdown', onPointerDown, { passive: true });
    element.addEventListener('touchmove', onTouchMove, { passive: true });
    element.addEventListener('keydown', onKeyDown, { passive: true });
    ownerWindow.addEventListener('pointermove', onPointerMove, { passive: true });
    ownerWindow.addEventListener('pointerup', onPointerEnd, { passive: true });
    ownerWindow.addEventListener('pointercancel', onPointerEnd, { passive: true });
    ownerWindow.addEventListener('blur', onPointerEnd, { passive: true });
    ownerWindow.addEventListener('touchend', onTouchEnd, { passive: true });
    ownerWindow.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return (): void => {
      scrollbarDragging.current = false;
      touchActive.current = false;
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('keydown', onKeyDown);
      ownerWindow.removeEventListener('pointermove', onPointerMove);
      ownerWindow.removeEventListener('pointerup', onPointerEnd);
      ownerWindow.removeEventListener('pointercancel', onPointerEnd);
      ownerWindow.removeEventListener('blur', onPointerEnd);
      ownerWindow.removeEventListener('touchend', onTouchEnd);
      ownerWindow.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [finishGesture, pause]);

  useEffect(() => {
    if (!replayVideo) return;

    const resetReplayScroll = (event: Event): void => {
      seeking.current = event.type === 'seeking';
      snapAfterSeek.current = true;
      prependAnchor.current = null;
      catchUp.current?.stop();
      pausedRef.current = null;
      setPausedState(null);
      catchUp.current?.follow(listRef.current, 0);
    };

    replayVideo.addEventListener('seeking', resetReplayScroll);
    replayVideo.addEventListener('seeked', resetReplayScroll);
    return (): void => {
      seeking.current = false;
      replayVideo.removeEventListener('seeking', resetReplayScroll);
      replayVideo.removeEventListener('seeked', resetReplayScroll);
    };
  }, [replayVideo]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const controller = createChatCatchUp(element);
    catchUp.current = controller;
    const observer = new ResizeObserver(follow);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    const doc = element.ownerDocument;
    doc.addEventListener('visibilitychange', follow);
    return (): void => {
      observer.disconnect();
      doc.removeEventListener('visibilitychange', follow);
      controller.stop();
      catchUp.current = null;
    };
  }, [follow]);

  useLayoutEffect(() => {
    const anchor = prependAnchor.current;
    const first = visibleItems[0];
    if (anchor && first && getChatItemKey(first) !== anchor.firstKey && scroller.current) {
      const containsAnchor = visibleItems.some((item) => getChatItemKey(item) === anchor.firstKey);
      if (containsAnchor) {
        scroller.current.scrollTop = anchor.top + Math.max(0, scroller.current.scrollHeight - anchor.height);
      }
      prependAnchor.current = null;
      return;
    }

    follow();
    if (visibleItems.length) snapAfterSeek.current = false;
  }, [catchUpDuration, follow, pausedItems, visibleItems]);

  return {
    items: visibleItems,
    paused: pausedState !== null,
    pauseId: pausedState?.id ?? 0,
    pausedScrollTop: pausedState?.scrollTop ?? 0,
    pendingCount,
    scroller,
    listRef,
    onScroll,
    onScrollbarDragChange,
    resume,
  };
}
