import { useEffect, useLayoutEffect, useRef } from 'react';
import { getAnchoredScrollTop, shouldPrefetchOlderMessages } from '~/common/chat/userCardModel';
import type { UserCardMessage } from '~/types/user';

interface ScrollSnapshot {
  anchor: HTMLElement;
  offset: number;
  top: number;
}
interface HistoryScrollOptions {
  messages: UserCardMessage[];
  loading: boolean;
  loadingMore: boolean;
  historyVersion: number;
  hasMore: boolean;
  loadMore: () => void;
}

function captureScrollSnapshot(element: HTMLDivElement): ScrollSnapshot | null {
  const containerTop = element.getBoundingClientRect().top;
  const anchor =
    Array.from(element.querySelectorAll<HTMLElement>('.zenx-user-card-message')).find(
      (message) => message.getBoundingClientRect().bottom > containerTop,
    ) ?? null;
  if (!anchor) return null;

  return {
    anchor,
    offset: anchor.getBoundingClientRect().top - containerTop,
    top: element.scrollTop,
  };
}

export function useUserCardHistoryScroll({
  messages,
  loading,
  loadingMore,
  historyVersion,
  hasMore,
  loadMore: onLoadMore,
}: HistoryScrollOptions) {
  const messagesElement = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);
  const loadPending = useRef(false);
  const scrollSnapshot = useRef<ScrollSnapshot | null>(null);

  useLayoutEffect(() => {
    const element = messagesElement.current;
    if (!element || loading) return;

    if (!initialized.current && messages.length > 0) {
      element.scrollTop = element.scrollHeight;
      initialized.current = true;
      return;
    }
  }, [loading, messages.length]);

  useLayoutEffect(() => {
    const element = messagesElement.current;
    const snapshot = scrollSnapshot.current;
    if (!element || !snapshot || historyVersion === 0) return;

    if (!snapshot.anchor.isConnected) {
      scrollSnapshot.current = null;
      loadPending.current = false;
      return;
    }

    const nextOffset = snapshot.anchor.getBoundingClientRect().top - element.getBoundingClientRect().top;
    element.scrollTop = getAnchoredScrollTop(snapshot.top, snapshot.offset, nextOffset);
    scrollSnapshot.current = null;
    loadPending.current = false;
  }, [historyVersion]);

  useEffect(() => {
    if (loadingMore) return;
    loadPending.current = false;
    scrollSnapshot.current = null;
  }, [loadingMore]);

  const loadOlderMessages = (element: HTMLDivElement): void => {
    if (loadPending.current) {
      scrollSnapshot.current = captureScrollSnapshot(element) ?? scrollSnapshot.current;
      return;
    }
    if (!shouldPrefetchOlderMessages(element.scrollTop, element.clientHeight, hasMore, loadingMore)) return;
    const snapshot = captureScrollSnapshot(element);
    if (!snapshot) return;

    loadPending.current = true;
    scrollSnapshot.current = snapshot;
    onLoadMore();
  };

  return { messagesElement, loadOlderMessages };
}
