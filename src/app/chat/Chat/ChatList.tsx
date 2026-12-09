import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FocusEvent, PointerEvent, RefObject } from 'react';
import { ChatRow } from '~/app/chat/Chat/ChatRow';
import type { ChatFeedItem } from '~/types/events';
import { useChatContext, useFirstLiveMessageId } from '~/app/chat/ChatContext';
import { getVisibleChatFeed } from '~/common/chat/chatFeed';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { useBlockedContent } from '~/modules/chat/blocked-content/useBlockedContent';

interface ChatListProps {
  items: ChatFeedItem[];
  listRef: RefObject<HTMLDivElement | null>;
  scrollerRef: RefObject<HTMLDivElement | null>;
  paused: boolean;
  pauseId: number;
  pausedScrollTop: number;
}

const DefaultRowHeight = 32;
const OverscanPx = 720;
const ScrollSyncThresholdPx = 280;
const ScrollHoverCooldownMs = 140;
const FallbackViewportHeight = 760;

// WeakMap keyed by immutable ChatFeedItem lets GC reclaim old entries automatically.
const itemSequenceMap = new WeakMap<ChatFeedItem, number>();
let nextItemSequence = 0;

function isAlternateItem(item: ChatFeedItem): boolean {
  let seq = itemSequenceMap.get(item);
  if (seq === undefined) {
    seq = nextItemSequence++;
    itemSequenceMap.set(item, seq);
  }
  return (seq & 1) === 1;
}

function findFirstIndexAtOffset(offsets: number[], target: number): number {
  let low = 0;
  let high = offsets.length - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if ((offsets[mid + 1] ?? 0) <= target) low = mid + 1;
    else high = mid;
  }
  return low;
}

export const ChatList = memo(function ChatList({
  items,
  scrollerRef,
  listRef,
  paused,
  pauseId,
  pausedScrollTop,
}: ChatListProps): React.JSX.Element {
  const { moderation, timeline, isVod, settings } = useChatContext();
  const moderationEvents = useToggleSetting('moderation-events');
  const isBlocked = useBlockedContent(settings.emotes);
  const showModerationState = moderation.access.canModerate || moderationEvents;
  const firstLiveMessageId = useFirstLiveMessageId(timeline);
  const measuredWidthRef = useRef(0);
  const syncedScrollRef = useRef({ pauseId: 0, top: 0 });
  const mountedWindowRef = useRef<{
    items: ChatFeedItem[];
    startIndex: number;
    endIndex: number;
    topSpacer: number;
  } | null>(null);
  const scrollAnchorRef = useRef<{ item: ChatFeedItem; contentTop: number } | null>(null);
  const scrollingRef = useRef(false);
  const activeRowKeyRef = useRef<string | null>(null);
  const lastPointerRef = useRef({ x: 0, y: 0, inside: false });
  const [heightCache, setHeightCache] = useState(() => new WeakMap<ChatFeedItem, number>());
  const heightCacheRef = useRef(heightCache);
  const [clientHeight, setClientHeight] = useState(FallbackViewportHeight);
  const [scrolledState, setScrolledState] = useState<{ pauseId: number; top: number } | null>(null);
  const [activeRowKey, setActiveRowKey] = useState<string | null>(null);

  // Use the exact pause scrollTop on the first paused frame so visible rows never unmount and flash.
  const effectiveScrollTop = paused ? (scrolledState?.pauseId === pauseId ? scrolledState.top : pausedScrollTop) : 0;

  // Keep ResizeObserver stable across pause/resume; invalidate cached row heights only when width changes.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    let frame = 0;
    const syncSize = (): void => {
      frame = 0;
      const nextHeight = scroller.clientHeight || FallbackViewportHeight;
      setClientHeight((current) => (current === nextHeight ? current : nextHeight));
      const nextWidth = scroller.clientWidth;
      if (nextWidth > 0 && nextWidth !== measuredWidthRef.current) {
        if (measuredWidthRef.current > 0) {
          const nextCache = new WeakMap<ChatFeedItem, number>();
          heightCacheRef.current = nextCache;
          setHeightCache(nextCache);
        }
        measuredWidthRef.current = nextWidth;
      }
    };

    const scheduleSizeSync = (): void => {
      if (!frame) frame = requestAnimationFrame(syncSize);
    };

    syncSize();

    const resizeObserver = new ResizeObserver(scheduleSizeSync);
    resizeObserver.observe(scroller);

    return (): void => {
      resizeObserver.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [scrollerRef]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !paused) return;

    syncedScrollRef.current = { pauseId, top: pausedScrollTop };
    let scrollFrame = 0;

    const syncPausedScroll = (): void => {
      scrollFrame = 0;
      const nextTop = scroller.scrollTop;
      const baseline = syncedScrollRef.current.pauseId === pauseId ? syncedScrollRef.current.top : pausedScrollTop;
      if ((nextTop === 0 && baseline !== 0) || Math.abs(nextTop - baseline) >= ScrollSyncThresholdPx) {
        // Refresh mounted row heights and capture the first visible row before shifting the virtual window
        // so unmounting rows into topSpacer never causes subpixel or late-load bounce.
        const list = listRef.current;
        const mounted = mountedWindowRef.current;
        if (list && mounted) {
          const scrollerRect = scroller.getBoundingClientRect();
          const rows = list.children;
          const offset = mounted.topSpacer > 0 ? 1 : 0;
          let anchor: { item: ChatFeedItem; contentTop: number } | null = null;

          for (let index = mounted.startIndex; index < mounted.endIndex; index++) {
            const item = mounted.items[index];
            const element = rows[offset + (index - mounted.startIndex)] as HTMLElement | undefined;
            if (!item || !element) break;
            const rect = element.getBoundingClientRect();
            if (rect.height > 0) heightCacheRef.current.set(item, rect.height);
            if (!anchor && rect.bottom > scrollerRect.top) {
              anchor = { item, contentTop: rect.top - scrollerRect.top + nextTop };
            }
          }
          scrollAnchorRef.current = anchor;
        }
        syncedScrollRef.current = { pauseId, top: nextTop };
        setScrolledState({ pauseId, top: nextTop });
      }
    };

    const onPausedScroll = (): void => {
      if (!scrollFrame) scrollFrame = requestAnimationFrame(syncPausedScroll);
    };

    scroller.addEventListener('scroll', onPausedScroll, { passive: true });
    return (): void => {
      if (scrollFrame) cancelAnimationFrame(scrollFrame);
      scroller.removeEventListener('scroll', onPausedScroll);
    };
  }, [pauseId, paused, pausedScrollTop, scrollerRef, listRef]);

  const setActiveRow = useCallback((nextKey: string | null): void => {
    if (activeRowKeyRef.current === nextKey) return;
    activeRowKeyRef.current = nextKey;
    setActiveRowKey(nextKey);
  }, []);

  const activateFromTarget = useCallback(
    (target: EventTarget | null): void => {
      if (!(target instanceof Element)) return;
      const row = target.closest<HTMLElement>('.zenx-message[data-row-key]');
      setActiveRow(row?.dataset.rowKey ?? null);
    },
    [setActiveRow],
  );

  // Suppress per-row ActionBar mounts/unmounts while messages stream past a stationary cursor during scroll.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    let endTimer = 0;
    const onScrollActivity = (): void => {
      scrollingRef.current = true;
      if (activeRowKeyRef.current !== null) setActiveRow(null);
      if (endTimer) window.clearTimeout(endTimer);
      endTimer = window.setTimeout(() => {
        endTimer = 0;
        scrollingRef.current = false;
        const pointer = lastPointerRef.current;
        if (!pointer.inside) return;
        const list = listRef.current;
        const hovered = scroller.ownerDocument.elementFromPoint(pointer.x, pointer.y);
        if (list && hovered && list.contains(hovered)) activateFromTarget(hovered);
      }, ScrollHoverCooldownMs);
    };

    scroller.addEventListener('wheel', onScrollActivity, { passive: true });
    if (paused) scroller.addEventListener('scroll', onScrollActivity, { passive: true });
    return (): void => {
      if (endTimer) window.clearTimeout(endTimer);
      scrollingRef.current = false;
      scroller.removeEventListener('wheel', onScrollActivity);
      if (paused) scroller.removeEventListener('scroll', onScrollActivity);
    };
  }, [activateFromTarget, paused, scrollerRef, setActiveRow, listRef]);

  const handlePointerOver = useCallback(
    (event: PointerEvent<HTMLDivElement>): void => {
      lastPointerRef.current = { x: event.clientX, y: event.clientY, inside: true };
      if (scrollingRef.current) return;
      activateFromTarget(event.target);
    },
    [activateFromTarget],
  );

  const handlePointerLeave = useCallback((): void => {
    lastPointerRef.current.inside = false;
    const list = listRef.current;
    const active = document.activeElement;
    if (list && active instanceof Element && list.contains(active) && active.matches(':focus-visible')) return;
    setActiveRow(null);
  }, [listRef, setActiveRow]);

  const handleFocus = useCallback(
    (event: FocusEvent<HTMLDivElement>): void => {
      if (event.target instanceof Element && event.target.matches(':focus-visible')) activateFromTarget(event.target);
    },
    [activateFromTarget],
  );

  const handleBlur = useCallback(
    (event: FocusEvent<HTMLDivElement>): void => {
      const list = listRef.current;
      if (list && event.relatedTarget instanceof Node && list.contains(event.relatedTarget)) return;
      setActiveRow(null);
    },
    [listRef, setActiveRow],
  );

  const visibleItems = useMemo(() => {
    const feed = getVisibleChatFeed(items, showModerationState);
    if (isBlocked.empty) return feed;
    return feed.filter((item) => item.kind !== 'message' || !isBlocked(item.message));
  }, [isBlocked, items, showModerationState]);

  const firstVisibleLiveMessageId = useMemo(() => {
    if (isVod || !firstLiveMessageId) return null;
    let reachedLive = false;
    for (const item of items) {
      if (item.kind !== 'message') continue;
      if (item.id === firstLiveMessageId) reachedLive = true;
      if (!reachedLive || (!isBlocked.empty && isBlocked(item.message))) continue;
      return item.id;
    }
    return null;
  }, [firstLiveMessageId, isBlocked, isVod, items]);

  // Compute the virtualized slice [startIndex, endIndex) so high-velocity chats stay under ~45 DOM rows.
  const windowLayout = useMemo(() => {
    const getItemHeight = (item: ChatFeedItem): number => heightCache.get(item) ?? DefaultRowHeight;
    const total = visibleItems.length;
    if (!total) return { startIndex: 0, endIndex: 0, topSpacer: 0, bottomSpacer: 0 };

    const height = Math.max(clientHeight, 320);

    if (!paused) {
      let accumulated = 0;
      const target = height + OverscanPx;
      let startIndex = total;
      while (startIndex > 0 && accumulated < target) {
        startIndex--;
        accumulated += getItemHeight(visibleItems[startIndex]!);
      }
      let topSpacer = 0;
      for (let index = 0; index < startIndex; index++) {
        topSpacer += getItemHeight(visibleItems[index]!);
      }
      return { startIndex, endIndex: total, topSpacer, bottomSpacer: 0 };
    }

    const offsets = new Array<number>(total + 1);
    offsets[0] = 0;
    for (let index = 0; index < total; index++) {
      offsets[index + 1] = offsets[index]! + getItemHeight(visibleItems[index]!);
    }
    const totalHeight = offsets[total]!;
    const viewTop = Math.max(0, effectiveScrollTop - OverscanPx);
    const viewBottom = effectiveScrollTop + height + OverscanPx;
    const startIndex = Math.min(total, findFirstIndexAtOffset(offsets, viewTop));
    let endIndex = startIndex;
    while (endIndex < total && offsets[endIndex]! < viewBottom) endIndex++;

    return {
      startIndex,
      endIndex,
      topSpacer: offsets[startIndex]!,
      bottomSpacer: Math.max(0, totalHeight - offsets[endIndex]!),
    };
  }, [clientHeight, effectiveScrollTop, heightCache, paused, visibleItems]);

  // Measure newly mounted rows with subpixel precision and anchor visible content across window shifts.
  useLayoutEffect(() => {
    heightCacheRef.current = heightCache;
    const list = listRef.current;
    if (!list) return;
    const scroller = scrollerRef.current;
    const scrollTop = paused && scroller ? scroller.scrollTop : 0;
    const { startIndex, endIndex, topSpacer } = windowLayout;
    mountedWindowRef.current = { items: visibleItems, startIndex, endIndex, topSpacer };

    const anchor = paused ? scrollAnchorRef.current : null;
    scrollAnchorRef.current = null;

    const rows = list.children;
    const offset = topSpacer > 0 ? 1 : 0;
    let cursor = topSpacer;
    let scrollAdjustment = 0;
    let anchorElement: HTMLElement | null = null;

    for (let index = startIndex; index < endIndex; index++) {
      const item = visibleItems[index];
      const element = rows[offset + (index - startIndex)] as HTMLElement | undefined;
      if (!item || !element) break;
      if (anchor && item === anchor.item) anchorElement = element;
      const cached = heightCache.get(item);
      if (cached !== undefined) {
        cursor += cached;
        continue;
      }
      const measured = element.getBoundingClientRect().height;
      if (measured > 0) {
        heightCache.set(item, measured);
        if (paused && cursor < scrollTop) {
          scrollAdjustment += measured - DefaultRowHeight;
        }
        cursor += measured;
      } else {
        cursor += DefaultRowHeight;
      }
    }

    if (paused && scroller) {
      if (anchor && anchorElement) {
        const scrollerRect = scroller.getBoundingClientRect();
        const actualContentTop = anchorElement.getBoundingClientRect().top - scrollerRect.top + scroller.scrollTop;
        const drift = actualContentTop - anchor.contentTop;
        if (Math.abs(drift) >= 0.5) {
          const adjustedTop = Math.max(0, scroller.scrollTop + drift);
          syncedScrollRef.current = { pauseId, top: adjustedTop };
          scroller.scrollTop = adjustedTop;
        }
      } else if (scrollAdjustment !== 0) {
        const adjustedTop = Math.max(0, scroller.scrollTop + scrollAdjustment);
        syncedScrollRef.current = { pauseId, top: adjustedTop };
        scroller.scrollTop = adjustedTop;
      }
    }
  }, [heightCache, pauseId, paused, scrollerRef, visibleItems, windowLayout, listRef]);

  const renderedItems = visibleItems.slice(windowLayout.startIndex, windowLayout.endIndex);

  return (
    <div
      ref={listRef}
      className="zenx-chat-list"
      data-vod={isVod || undefined}
      onPointerOver={handlePointerOver}
      onPointerLeave={handlePointerLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {windowLayout.topSpacer > 0 && (
        <div className="zenx-chat-spacer" style={{ height: windowLayout.topSpacer }} aria-hidden="true" />
      )}
      {renderedItems.map((item, offset) => {
        const index = windowLayout.startIndex + offset;
        const rowKey = `${item.kind}-${item.id}`;
        return (
          <ChatRow
            key={rowKey}
            rowKey={rowKey}
            item={item}
            active={activeRowKey === rowKey}
            alt={isAlternateItem(item)}
            firstRow={index === 0}
            showModerationState={showModerationState}
            firstLive={!isVod && item.kind === 'message' && item.id === firstVisibleLiveMessageId}
          />
        );
      })}
      {windowLayout.bottomSpacer > 0 && (
        <div className="zenx-chat-spacer" style={{ height: windowLayout.bottomSpacer }} aria-hidden="true" />
      )}
    </div>
  );
});
