import type { ChatFeedItem } from '~/types/events';
import type { UIEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

function getChatItemKey(item: ChatFeedItem): string {
  return `${item.kind}-${item.id}`;
}

export function isChatAtBottom(scroller: HTMLElement, threshold = 32): boolean {
  const remaining = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
  return remaining <= threshold;
}

export function getVisibleChatItems(items: ChatFeedItem[], pausedItems: ChatFeedItem[] | null): ChatFeedItem[] {
  if (!pausedItems) return items;

  const lastPausedItem = pausedItems.at(-1);
  if (!lastPausedItem) return [];

  const lastPausedKey = getChatItemKey(lastPausedItem);
  const lastPausedIndex = items.findIndex((item) => getChatItemKey(item) === lastPausedKey);
  if (lastPausedIndex >= 0) return items.slice(0, lastPausedIndex + 1);

  return pausedItems;
}

export function preservePausedChatItems(items: ChatFeedItem[], pausedItems: ChatFeedItem[] | null): ChatFeedItem[] {
  if (!pausedItems) return items;

  const currentKeys = new Set(items.map(getChatItemKey));
  const preservedItems = pausedItems.filter((item) => !currentKeys.has(getChatItemKey(item)));
  return [...preservedItems, ...items];
}

export function getPendingChatCount(items: ChatFeedItem[], visibleItems: ChatFeedItem[]): number {
  const visibleIds = new Set(visibleItems.map(getChatItemKey));
  return items.filter((item) => !visibleIds.has(getChatItemKey(item))).length;
}

export function getCatchUpScrollTop(start: number, target: number, elapsed: number, duration: number): number {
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
): ChatScrollState {
  const scroller = useRef<HTMLDivElement>(null);
  const scrollAnimation = useRef(0);
  const scrollStart = useRef(0);
  const scrollStartedAt = useRef(0);
  const scrollDuration = useRef(0);
  const initialized = useRef(false);
  const loadingPrevious = useRef(false);
  const seeking = useRef(false);
  const prependScrollHeight = useRef<number | null>(null);
  const [pausedItems, setPausedItems] = useState<ChatFeedItem[] | null>(null);
  const scrollItems = useMemo(() => preservePausedChatItems(items, pausedItems), [items, pausedItems]);
  const visibleItems = useMemo(() => getVisibleChatItems(scrollItems, pausedItems), [pausedItems, scrollItems]);
  const pendingCount = useMemo(() => getPendingChatCount(scrollItems, visibleItems), [scrollItems, visibleItems]);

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
    setPausedItems(null);
    requestAnimationFrame(() => scrollToBottom(catchUpDuration));
  }, [catchUpDuration, scrollToBottom]);

  const onScroll = useCallback(
    (event: UIEvent<HTMLDivElement>): void => {
      if (
        scrollAnimation.current ||
        seeking.current ||
        !event.currentTarget.isConnected ||
        !event.currentTarget.clientHeight
      )
        return;

      if (event.currentTarget.scrollTop <= 48 && onLoadPrevious && !loadingPrevious.current) {
        loadingPrevious.current = true;
        prependScrollHeight.current = event.currentTarget.scrollHeight;
        void onLoadPrevious().finally(() => {
          loadingPrevious.current = false;
          requestAnimationFrame(() => {
            prependScrollHeight.current = null;
          });
        });
      }

      if (isChatAtBottom(event.currentTarget)) {
        if (pausedItems) setPausedItems(null);
        return;
      }

      if (!pausedItems) setPausedItems(items);
    },
    [items, onLoadPrevious, pausedItems],
  );

  useEffect(() => {
    if (!onLoadPrevious) return;

    const resetReplayScroll = (event: Event): void => {
      const video = document.querySelector('#video-player') ?? document.querySelector('video');
      if (event.target !== video) return;

      seeking.current = event.type === 'seeking';
      prependScrollHeight.current = null;
      initialized.current = false;
      setPausedItems(null);
      scrollToBottom(0);
    };

    document.addEventListener('seeking', resetReplayScroll, true);
    document.addEventListener('seeked', resetReplayScroll, true);
    return (): void => {
      seeking.current = false;
      document.removeEventListener('seeking', resetReplayScroll, true);
      document.removeEventListener('seeked', resetReplayScroll, true);
    };
  }, [onLoadPrevious, scrollToBottom]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!onLoadPrevious || pausedItems || !element) return;

    const observer = new ResizeObserver(() => scrollToBottom(0));
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return (): void => observer.disconnect();
  }, [onLoadPrevious, pausedItems, scrollToBottom]);

  useLayoutEffect(() => {
    if (prependScrollHeight.current !== null && scroller.current) {
      const addedHeight = scroller.current.scrollHeight - prependScrollHeight.current;
      scroller.current.scrollTop += Math.max(0, addedHeight);
      prependScrollHeight.current = null;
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
