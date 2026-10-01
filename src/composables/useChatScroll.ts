import type { ChatFeedItem } from '~/types/events';
import type { UIEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

function getChatItemKey(item: ChatFeedItem): string {
  return `${item.kind}-${item.id}`;
}

function isChatAtBottom(scroller: HTMLElement, threshold = 32): boolean {
  const remaining = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
  return remaining <= threshold;
}

function getPausedChat(
  items: ChatFeedItem[],
  paused: ChatFeedItem[] | null,
): { visible: ChatFeedItem[]; pending: number } {
  if (!paused) return { visible: items, pending: 0 };
  const current = new Map(items.map((item) => [getChatItemKey(item), item]));
  const lastPaused = paused.at(-1);
  const lastIndex = lastPaused ? items.findIndex((item) => getChatItemKey(item) === getChatItemKey(lastPaused)) : -1;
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

function getCatchUpScrollTop(start: number, target: number, elapsed: number, duration: number): number {
  if (duration <= 0) return target;

  const progress = Math.min(1, Math.max(0, elapsed / duration));
  return start + (target - start) * progress;
}

interface ChatScrollState {
  items: ChatFeedItem[];
  paused: boolean;
  pendingCount: number;
  scroller: React.RefObject<HTMLDivElement | null>;
  onScroll: (event: UIEvent<HTMLDivElement>) => void;
  resume: () => void;
}

function getScrollBottom(element: HTMLElement): number {
  return Math.max(0, element.scrollHeight - element.clientHeight);
}

export function useChatScroll(
  items: ChatFeedItem[],
  onLoadPrevious?: () => Promise<void>,
  catchUpDuration = 0,
  replayVideo: HTMLVideoElement | null = null,
): ChatScrollState {
  const scroller = useRef<HTMLDivElement>(null);
  const scrollAnimation = useRef(0);
  const scrollStart = useRef(0);
  const scrollStartedAt = useRef(0);
  const scrollDuration = useRef(0);
  const initialized = useRef(false);
  const loadingPrevious = useRef(false);
  const seeking = useRef(false);
  const prependAnchor = useRef<{ firstKey: string; height: number; top: number } | null>(null);
  const [pausedItems, setPausedItems] = useState<ChatFeedItem[] | null>(null);
  const { visible: visibleItems, pending: pendingCount } = useMemo(
    () => getPausedChat(items, pausedItems),
    [items, pausedItems],
  );

  const scrollToBottom = useCallback((duration: number): void => {
    const element = scroller.current;
    if (!element) return;

    const target = getScrollBottom(element);
    scrollDuration.current = duration;
    if (duration <= 0 || Math.abs(target - element.scrollTop) < 1) {
      cancelAnimationFrame(scrollAnimation.current);
      scrollAnimation.current = 0;
      scrollStartedAt.current = 0;
      element.scrollTop = target;
      return;
    }

    if (scrollAnimation.current) return;

    scrollStart.current = element.scrollTop;
    scrollStartedAt.current = performance.now();

    const animate = (time: number): void => {
      const elapsed = time - scrollStartedAt.current;
      const liveTarget = getScrollBottom(element);
      const nextScrollTop = getCatchUpScrollTop(scrollStart.current, liveTarget, elapsed, scrollDuration.current);
      element.scrollTop = nextScrollTop;

      if (elapsed < scrollDuration.current) {
        scrollAnimation.current = requestAnimationFrame(animate);
        return;
      }

      element.scrollTop = getScrollBottom(element);
      scrollAnimation.current = 0;
      scrollStartedAt.current = 0;
    };

    scrollAnimation.current = requestAnimationFrame(animate);
  }, []);

  const resume = useCallback((): void => {
    prependAnchor.current = null;
    setPausedItems(null);
  }, []);

  const onScroll = useCallback(
    (event: UIEvent<HTMLDivElement>): void => {
      if (
        scrollAnimation.current ||
        seeking.current ||
        !event.currentTarget.isConnected ||
        !event.currentTarget.clientHeight
      )
        return;

      if (isChatAtBottom(event.currentTarget)) {
        if (pausedItems) setPausedItems(null);
        return;
      }

      if (event.currentTarget.scrollTop <= 48 && onLoadPrevious && !loadingPrevious.current) {
        loadingPrevious.current = true;
        const first = items[0];
        prependAnchor.current = first
          ? {
              firstKey: getChatItemKey(first),
              height: event.currentTarget.scrollHeight,
              top: event.currentTarget.scrollTop,
            }
          : null;
        void onLoadPrevious().finally(() => {
          loadingPrevious.current = false;
        });
      }

      if (!pausedItems) setPausedItems(items);
    },
    [items, onLoadPrevious, pausedItems],
  );

  useEffect(() => {
    if (!replayVideo) return;

    const resetReplayScroll = (event: Event): void => {
      seeking.current = event.type === 'seeking';
      prependAnchor.current = null;
      initialized.current = false;
      setPausedItems(null);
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

    const observer = new ResizeObserver(() => scrollToBottom(0));
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return (): void => observer.disconnect();
  }, [pausedItems, scrollToBottom]);

  useLayoutEffect(() => {
    const anchor = prependAnchor.current;
    const first = visibleItems[0];
    if (anchor && first && getChatItemKey(first) !== anchor.firstKey && scroller.current) {
      const containsAnchor = visibleItems.some((item) => getChatItemKey(item) === anchor.firstKey);
      if (containsAnchor)
        scroller.current.scrollTop = anchor.top + Math.max(0, scroller.current.scrollHeight - anchor.height);
      prependAnchor.current = null;
      return;
    }

    if (!pausedItems) {
      scrollToBottom(initialized.current ? catchUpDuration : 0);
      initialized.current = true;
    }
  }, [catchUpDuration, pausedItems, scrollToBottom, visibleItems]);

  useEffect(
    () => (): void => {
      cancelAnimationFrame(scrollAnimation.current);
    },
    [],
  );

  return {
    items: visibleItems,
    paused: pausedItems !== null,
    pendingCount,
    scroller,
    onScroll,
    resume,
  };
}
