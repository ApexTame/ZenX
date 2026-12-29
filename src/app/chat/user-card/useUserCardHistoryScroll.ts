import { useEffect, useLayoutEffect, useRef } from 'react';
import { shouldPrefetchOlderMessages } from '~/app/chat/user-card/userCardModel';
import type { UserCardMessage } from '~/types/user';

export interface ScrollSnapshot {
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

export function captureScrollSnapshot(element: HTMLDivElement, selector: string): ScrollSnapshot | null {
  const containerTop = element.getBoundingClientRect().top;
  for (const anchor of element.querySelectorAll<HTMLElement>(selector)) {
    const rect = anchor.getBoundingClientRect();
    if (rect.bottom > containerTop) return { anchor, offset: rect.top - containerTop, top: element.scrollTop };
  }
  return null;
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
  const followsLatest = useRef(true);
  const previousVersion = useRef(historyVersion);
  const loadPending = useRef(false);
  const scrollSnapshot = useRef<ScrollSnapshot | null>(null);

  useLayoutEffect(() => {
    const element = messagesElement.current;
    if (!element || loading) return;

    if (!initialized.current && messages.length > 0) {
      element.scrollTop = element.scrollHeight;
      initialized.current = true;
    } else if (previousVersion.current !== historyVersion && scrollSnapshot.current) {
      const snapshot = scrollSnapshot.current;
      if (snapshot.anchor.isConnected) {
        const nextOffset = snapshot.anchor.getBoundingClientRect().top - element.getBoundingClientRect().top;
        element.scrollTop = snapshot.top + nextOffset - snapshot.offset;
      }
      scrollSnapshot.current = null;
      loadPending.current = false;
    } else if (followsLatest.current && !loadPending.current) {
      element.scrollTop = element.scrollHeight;
    }
    previousVersion.current = historyVersion;
  }, [loading, messages, historyVersion]);

  useEffect(() => {
    if (loadingMore || loading) return;
    loadPending.current = false;
    scrollSnapshot.current = null;
  }, [historyVersion, loading, loadingMore]);

  const loadPage = (): void => {
    const element = messagesElement.current;
    if (!element || loadPending.current || loading || loadingMore) return;
    loadPending.current = true;
    scrollSnapshot.current = captureScrollSnapshot(element, '.zenx-user-card-message');
    onLoadMore();
  };

  const loadOlderMessages = (element: HTMLDivElement): void => {
    followsLatest.current = element.scrollHeight - element.clientHeight - element.scrollTop <= 4;
    if (loadPending.current) {
      scrollSnapshot.current = captureScrollSnapshot(element, '.zenx-user-card-message') ?? scrollSnapshot.current;
      return;
    }
    if (!shouldPrefetchOlderMessages(element.scrollTop, element.clientHeight, hasMore, loadingMore)) return;
    loadPage();
  };

  return { messagesElement, loadOlderMessages, loadPage };
}
