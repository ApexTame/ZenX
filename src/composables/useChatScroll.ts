import type { UIEvent } from 'react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getPendingChatCount, getVisibleChatItems, isChatAtBottom, preservePausedChatItems } from '~/common/messages';
import type { ChatFeedItem } from '~/types/events';

interface ChatScrollState {
  items: ChatFeedItem[];
  paused: boolean;
  pendingCount: number;
  scroller: React.RefObject<HTMLDivElement | null>;
  onScroll: (event: UIEvent<HTMLDivElement>) => void;
  resume: () => void;
}

export function useChatScroll(
  items: ChatFeedItem[],
  onLoadPrevious?: () => Promise<void>,
  catchUpDuration = 0,
): ChatScrollState {
  const scroller = useRef<HTMLDivElement>(null);
  const scrollAnimation = useRef(0);
  const initialized = useRef(false);
  const loadingPrevious = useRef(false);
  const prependScrollHeight = useRef<number | null>(null);
  const [pausedItems, setPausedItems] = useState<ChatFeedItem[] | null>(null);
  const scrollItems = useMemo(() => preservePausedChatItems(items, pausedItems), [items, pausedItems]);
  const visibleItems = useMemo(() => getVisibleChatItems(scrollItems, pausedItems), [pausedItems, scrollItems]);
  const pendingCount = useMemo(() => getPendingChatCount(scrollItems, visibleItems), [scrollItems, visibleItems]);

  const scrollToBottom = useCallback((duration: number): void => {
    const element = scroller.current;
    cancelAnimationFrame(scrollAnimation.current);
    scrollAnimation.current = 0;
    if (!element) return;

    const target = element.scrollHeight - element.clientHeight;
    if (duration <= 0 || Math.abs(target - element.scrollTop) < 1) {
      element.scrollTop = target;
      return;
    }

    const start = element.scrollTop;
    const distance = target - start;
    const startedAt = performance.now();
    const animate = (time: number): void => {
      const progress = Math.min(1, (time - startedAt) / duration);
      const easedProgress = 1 - (1 - progress) ** 3;
      element.scrollTop = start + distance * easedProgress;

      if (progress < 1) scrollAnimation.current = requestAnimationFrame(animate);
      else scrollAnimation.current = 0;
    };

    scrollAnimation.current = requestAnimationFrame(animate);
  }, []);

  const resume = useCallback((): void => {
    setPausedItems(null);
    requestAnimationFrame(() => scrollToBottom(catchUpDuration));
  }, [catchUpDuration, scrollToBottom]);

  const onScroll = useCallback(
    (event: UIEvent<HTMLDivElement>): void => {
      if (scrollAnimation.current) return;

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
