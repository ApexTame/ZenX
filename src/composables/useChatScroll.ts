import type { ChatFeedItem } from '~/types/events';
import type { UIEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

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
  const current = new Map(items.map((item) => [getChatItemKey(item), item]));
  const lastPaused = paused.at(-1);
  const lastPausedKey = lastPaused ? getChatItemKey(lastPaused) : '';
  const lastIndex = lastPaused ? items.findIndex((item) => getChatItemKey(item) === lastPausedKey) : -1;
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

  const scrollToBottom = useCallback((duration: number): void => {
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
      lastProgrammaticScrollTop.current = target;
      if (element.scrollTop !== target) element.scrollTop = target;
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
      const progress = Math.min(1, Math.max(0, elapsed / scrollDuration.current));
      const nextTop = scrollStart.current + (liveTarget - scrollStart.current) * progress;
      lastProgrammaticScrollTop.current = nextTop;
      element.scrollTop = nextTop;

      if (elapsed < scrollDuration.current) {
        scrollAnimation.current = requestAnimationFrame(animate);
        return;
      }

      const finalTarget = getScrollBottom(element);
      lastProgrammaticScrollTop.current = finalTarget;
      element.scrollTop = finalTarget;
      scrollAnimation.current = 0;
      scrollStartedAt.current = 0;
    };

    scrollAnimation.current = requestAnimationFrame(animate);
  }, []);

  const resume = useCallback((): void => {
    prependAnchor.current = null;
    pausedRef.current = null;
    setPausedState(null);
  }, []);

  const onScroll = useCallback(
    (event: UIEvent<HTMLDivElement>): void => {
      const element = event.currentTarget;
      if (seeking.current || !element.isConnected || !element.clientHeight) return;

      if (scrollAnimation.current) {
        const expected = lastProgrammaticScrollTop.current;
        // Let upward user scrolling interrupt smooth catch-up instead of yanking the user back down.
        if (expected === null || element.scrollTop >= expected - 8) return;
        cancelScrollFrames();
      }

      if (isChatAtBottom(element)) {
        if (pausedRef.current) {
          pausedRef.current = null;
          setPausedState(null);
        }
        return;
      }

      const loadPrevious = onLoadPreviousRef.current;
      if (element.scrollTop <= 48 && loadPrevious && !loadingPrevious.current) {
        loadingPrevious.current = true;
        const first = itemsRef.current[0];
        prependAnchor.current = first
          ? {
              firstKey: getChatItemKey(first),
              height: element.scrollHeight,
              top: element.scrollTop,
            }
          : null;
        void loadPrevious().finally(() => {
          loadingPrevious.current = false;
        });
      }

      if (!pausedRef.current) {
        // Update ref synchronously so a queued ResizeObserver rAF cannot race ahead and unpause chat.
        cancelScrollFrames();
        pausedRef.current = itemsRef.current;
        pauseSequence.current += 1;
        setPausedState({ id: pauseSequence.current, items: itemsRef.current, scrollTop: element.scrollTop });
      }
    },
    [cancelScrollFrames],
  );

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

    // Batch multiple same-frame image/layout resizes into one bottom-pin write.
    const schedulePin = (): void => {
      if (resizePinFrame.current || pausedRef.current) return;
      resizePinFrame.current = requestAnimationFrame(() => {
        resizePinFrame.current = 0;
        if (!pausedRef.current) scrollToBottom(0);
      });
    };

    const observer = new ResizeObserver(schedulePin);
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
        scroller.current.scrollTop = anchor.top + Math.max(0, scroller.current.scrollHeight - anchor.height);
      }
      prependAnchor.current = null;
      return;
    }

    if (!pausedItems && !pausedRef.current) {
      if (resizePinFrame.current) {
        cancelAnimationFrame(resizePinFrame.current);
        resizePinFrame.current = 0;
      }
      scrollToBottom(initialized.current ? catchUpDuration : 0);
      initialized.current = true;
    }
  }, [catchUpDuration, pausedItems, scrollToBottom, visibleItems]);

  useEffect(() => cancelScrollFrames, [cancelScrollFrames]);

  return {
    items: visibleItems,
    paused: pausedState !== null,
    pauseId: pausedState?.id ?? 0,
    pausedScrollTop: pausedState?.scrollTop ?? 0,
    pendingCount,
    scroller,
    onScroll,
    resume,
  };
}
