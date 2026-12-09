import type { ChatFeedItem } from '~/types/events';
import type { UIEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

const UserScrollWindowMs = 400;
const ProgrammaticScrollGraceMs = 250;
const ScrollUpKeys = new Set(['ArrowUp', 'PageUp', 'Home']);

function getChatItemKey(item: ChatFeedItem): string {
  return `${item.kind}-${item.id}`;
}

function isChatAtBottom(scroller: HTMLElement, threshold = 32): boolean {
  return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= threshold;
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

function getScrollBottom(element: HTMLElement): number {
  return Math.max(0, element.scrollHeight - element.clientHeight);
}

interface ChatScrollState {
  items: ChatFeedItem[];
  paused: boolean;
  pauseId: number;
  pausedScrollTop: number;
  pendingCount: number;
  scroller: React.RefObject<HTMLDivElement | null>;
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
  const scroller = useRef<HTMLDivElement>(null);
  const scrollAnimation = useRef(0);
  const resizePinFrame = useRef(0);
  const lastProgrammaticScrollTop = useRef<number | null>(null);
  const lastProgrammaticAt = useRef(0);
  const lastObservedScrollTop = useRef(0);
  const lastPinnedScrollHeight = useRef(0);
  const userScrollUntil = useRef(0);
  const scrollbarDragging = useRef(false);
  const touchActive = useRef(false);
  const snapOnNextLayout = useRef(false);
  const scrollStart = useRef(0);
  const scrollStartedAt = useRef(0);
  const scrollDuration = useRef(0);
  const initialized = useRef(false);
  const loadingPrevious = useRef(false);
  const seeking = useRef(false);
  const prependAnchor = useRef<{ firstKey: string; height: number; top: number } | null>(null);
  const pauseSequence = useRef(0);
  const [pausedState, setPausedState] = useState<{ id: number; items: ChatFeedItem[]; scrollTop: number } | null>(null);
  const pausedItems = pausedState?.items ?? null;
  const itemsRef = useRef(items);
  const pausedRef = useRef(pausedItems);
  const onLoadPreviousRef = useRef(onLoadPrevious);

  useLayoutEffect(() => {
    itemsRef.current = items;
    pausedRef.current = pausedItems;
    onLoadPreviousRef.current = onLoadPrevious;
  });

  const { visible: visibleItems, pending: pendingCount } = useMemo(
    () => getPausedChat(items, pausedItems),
    [items, pausedItems],
  );

  const cancelScrollFrames = useCallback((): void => {
    if (scrollAnimation.current) {
      cancelAnimationFrame(scrollAnimation.current);
      scrollAnimation.current = 0;
    }
    if (resizePinFrame.current) {
      cancelAnimationFrame(resizePinFrame.current);
      resizePinFrame.current = 0;
    }
    scrollStartedAt.current = 0;
    lastProgrammaticScrollTop.current = null;
  }, []);

  const writeScrollTop = useCallback((element: HTMLElement, top: number, pinToMax = false): void => {
    lastProgrammaticAt.current = performance.now();
    if (pinToMax) {
      const scrollHeight = element.scrollHeight;
      const target = Math.max(0, scrollHeight - element.clientHeight);
      // Setting scrollHeight lets the browser clamp to the exact subpixel bottom under fractional DPI scaling.
      element.scrollTop = scrollHeight;
      lastPinnedScrollHeight.current = scrollHeight;
      lastProgrammaticScrollTop.current = target;
      lastObservedScrollTop.current = target;
      return;
    }
    const clamped = Math.max(0, top);
    if (Math.abs(element.scrollTop - clamped) >= 0.5) {
      element.scrollTop = clamped;
    }
    lastProgrammaticScrollTop.current = clamped;
    lastObservedScrollTop.current = clamped;
  }, []);

  const scrollToBottom = useCallback(
    (duration: number): void => {
      const element = scroller.current;
      if (!element || pausedRef.current) return;

      const target = getScrollBottom(element);
      scrollDuration.current = duration;
      if (duration <= 0 || Math.abs(target - element.scrollTop) < 1) {
        if (scrollAnimation.current) {
          cancelAnimationFrame(scrollAnimation.current);
          scrollAnimation.current = 0;
        }
        scrollStartedAt.current = 0;
        writeScrollTop(element, target, true);
        return;
      }

      if (scrollAnimation.current) return;

      scrollStart.current = element.scrollTop;
      scrollStartedAt.current = performance.now();

      const animate = (time: number): void => {
        if (pausedRef.current) {
          scrollAnimation.current = 0;
          scrollStartedAt.current = 0;
          lastProgrammaticScrollTop.current = null;
          return;
        }
        const elapsed = time - scrollStartedAt.current;
        const liveTarget = getScrollBottom(element);
        if (liveTarget < scrollStart.current) scrollStart.current = liveTarget;
        const progress = Math.min(1, Math.max(0, elapsed / scrollDuration.current));
        const nextTop = scrollStart.current + (liveTarget - scrollStart.current) * progress;
        writeScrollTop(element, nextTop);

        if (elapsed < scrollDuration.current) {
          scrollAnimation.current = requestAnimationFrame(animate);
          return;
        }

        writeScrollTop(element, getScrollBottom(element), true);
        scrollAnimation.current = 0;
        scrollStartedAt.current = 0;
      };

      scrollAnimation.current = requestAnimationFrame(animate);
    },
    [writeScrollTop],
  );

  const scheduleBottomPin = useCallback((): void => {
    const element = scroller.current;
    if (resizePinFrame.current || pausedRef.current || scrollAnimation.current || !element) return;
    if (element.scrollHeight === lastPinnedScrollHeight.current && isChatAtBottom(element, 2)) return;
    resizePinFrame.current = requestAnimationFrame(() => {
      resizePinFrame.current = 0;
      if (!pausedRef.current && !scrollAnimation.current) scrollToBottom(0);
    });
  }, [scrollToBottom]);

  const maybeLoadPrevious = useCallback((element: HTMLElement): void => {
    const loadPrevious = onLoadPreviousRef.current;
    if (element.scrollTop > 48 || !loadPrevious || loadingPrevious.current) return;
    loadingPrevious.current = true;
    const first = itemsRef.current[0];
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
    snapOnNextLayout.current = true;
    setPausedState(null);
  }, []);

  const onScrollbarDragChange = useCallback(
    (dragging: boolean): void => {
      scrollbarDragging.current = dragging;
      userScrollUntil.current = performance.now() + UserScrollWindowMs;
      if (dragging && scrollAnimation.current) cancelScrollFrames();
    },
    [cancelScrollFrames],
  );

  const onScroll = useCallback(
    (event: UIEvent<HTMLDivElement>): void => {
      const element = event.currentTarget;
      if (seeking.current || !element.isConnected || !element.clientHeight) return;

      const currentTop = element.scrollTop;
      const previousTop = lastObservedScrollTop.current;
      lastObservedScrollTop.current = currentTop;
      if (pausedRef.current) {
        if (isChatAtBottom(element, 8)) {
          pausedRef.current = null;
          scrollbarDragging.current = false;
          snapOnNextLayout.current = true;
          setPausedState(null);
          return;
        }
        maybeLoadPrevious(element);
        return;
      }

      const atBottom = isChatAtBottom(element);
      if (atBottom) return;

      const now = performance.now();
      const userScrolling = scrollbarDragging.current || touchActive.current || now <= userScrollUntil.current;
      const movedUpward = currentTop < previousTop - 1;

      if (scrollAnimation.current) {
        const expected = lastProgrammaticScrollTop.current;
        // Let upward user scrolling interrupt smooth catch-up instead of yanking the user back down.
        if (!userScrolling || (!scrollbarDragging.current && expected !== null && currentTop >= expected - 2)) return;
        cancelScrollFrames();
      } else {
        const recentProgrammatic = now - lastProgrammaticAt.current < ProgrammaticScrollGraceMs;
        // Ignore non-user scroll events caused by async programmatic pins, new rows/emotes/previews growing scrollHeight,
        // or fullscreen reparenting resetting scrollTop to 0; re-pin to the bottom instead of falsely pausing chat.
        const isUserPause =
          scrollbarDragging.current ||
          (userScrolling && movedUpward) ||
          (!recentProgrammatic && movedUpward && currentTop > 0);
        if (!isUserPause) {
          scheduleBottomPin();
          return;
        }
      }

      // Update ref synchronously so a queued ResizeObserver rAF cannot race ahead and unpause chat.
      cancelScrollFrames();
      pausedRef.current = itemsRef.current;
      pauseSequence.current += 1;
      setPausedState({ id: pauseSequence.current, items: itemsRef.current, scrollTop: currentTop });
      maybeLoadPrevious(element);
    },
    [cancelScrollFrames, maybeLoadPrevious, scheduleBottomPin],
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
      if (event.deltaY >= 0) return;
      extendUserScroll();
      if (scrollAnimation.current) cancelScrollFrames();
    };

    const onPointerDown = (event: PointerEvent): void => {
      // Clicking the scrollbar track/thumb targets the scroller itself rather than a message descendant.
      if (event.target !== element && event.button !== 1) return;
      scrollbarDragging.current = true;
      extendUserScroll();
      if (scrollAnimation.current) cancelScrollFrames();
    };

    const onPointerEnd = (): void => {
      if (!scrollbarDragging.current) return;
      scrollbarDragging.current = false;
      extendUserScroll();
    };

    // Native scrollbar drags can swallow pointerup in Chromium/Firefox; clear the flag once no buttons are held.
    const onPointerMove = (event: PointerEvent): void => {
      if (scrollbarDragging.current && event.buttons === 0) scrollbarDragging.current = false;
    };

    const onTouchStart = (): void => {
      touchActive.current = true;
      extendUserScroll();
    };

    const onTouchMove = (): void => {
      extendUserScroll();
      if (scrollAnimation.current) cancelScrollFrames();
    };

    const onTouchEnd = (): void => {
      if (!touchActive.current) return;
      touchActive.current = false;
      extendUserScroll();
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (!ScrollUpKeys.has(event.key) && !(event.key === ' ' && event.shiftKey)) return;
      extendUserScroll();
      if (scrollAnimation.current) cancelScrollFrames();
    };

    element.addEventListener('wheel', onWheel, { passive: true });
    element.addEventListener('pointerdown', onPointerDown, { passive: true });
    element.addEventListener('touchstart', onTouchStart, { passive: true });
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
      element.removeEventListener('touchstart', onTouchStart);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('keydown', onKeyDown);
      ownerWindow.removeEventListener('pointermove', onPointerMove);
      ownerWindow.removeEventListener('pointerup', onPointerEnd);
      ownerWindow.removeEventListener('pointercancel', onPointerEnd);
      ownerWindow.removeEventListener('blur', onPointerEnd);
      ownerWindow.removeEventListener('touchend', onTouchEnd);
      ownerWindow.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [cancelScrollFrames]);

  useEffect(() => {
    if (!replayVideo) return;

    const resetReplayScroll = (event: Event): void => {
      seeking.current = event.type === 'seeking';
      prependAnchor.current = null;
      initialized.current = false;
      pausedRef.current = null;
      setPausedState(null);
      scrollToBottom(0);
    };

    replayVideo.addEventListener('seeking', resetReplayScroll);
    replayVideo.addEventListener('seeked', resetReplayScroll);
    return (): void => {
      seeking.current = false;
      replayVideo.removeEventListener('seeking', resetReplayScroll);
      replayVideo.removeEventListener('seeked', resetReplayScroll);
    };
  }, [replayVideo, scrollToBottom]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (pausedItems || !element) return;

    const onResize = (): void => {
      if (pausedRef.current || scrollAnimation.current) return;
      if (element.scrollHeight === lastPinnedScrollHeight.current && isChatAtBottom(element, 2)) return;
      scrollToBottom(0);
    };

    const observer = new ResizeObserver(onResize);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return (): void => {
      observer.disconnect();
      if (resizePinFrame.current) {
        cancelAnimationFrame(resizePinFrame.current);
        resizePinFrame.current = 0;
      }
    };
  }, [pausedItems, scrollToBottom]);

  useLayoutEffect(() => {
    const anchor = prependAnchor.current;
    const first = visibleItems[0];
    if (anchor && first && getChatItemKey(first) !== anchor.firstKey && scroller.current) {
      const containsAnchor = visibleItems.some((item) => getChatItemKey(item) === anchor.firstKey);
      if (containsAnchor) {
        writeScrollTop(scroller.current, anchor.top + Math.max(0, scroller.current.scrollHeight - anchor.height));
      }
      prependAnchor.current = null;
      return;
    }

    if (!visibleItems.length) {
      initialized.current = false;
      lastObservedScrollTop.current = 0;
      return;
    }

    if (!pausedItems && !pausedRef.current) {
      if (resizePinFrame.current) {
        cancelAnimationFrame(resizePinFrame.current);
        resizePinFrame.current = 0;
      }
      const instant = !initialized.current || snapOnNextLayout.current;
      snapOnNextLayout.current = false;
      scrollToBottom(instant ? 0 : catchUpDuration);
      initialized.current = true;
    }
  }, [catchUpDuration, pausedItems, scrollToBottom, visibleItems, writeScrollTop]);

  useEffect(() => cancelScrollFrames, [cancelScrollFrames]);

  return {
    items: visibleItems,
    paused: pausedState !== null,
    pauseId: pausedState?.id ?? 0,
    pausedScrollTop: pausedState?.scrollTop ?? 0,
    pendingCount,
    scroller,
    onScroll,
    onScrollbarDragChange,
    resume,
  };
}
