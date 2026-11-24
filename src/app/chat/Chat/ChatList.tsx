import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { ChatRow } from '~/app/chat/Chat/ChatRow';
import type { ChatFeedItem } from '~/types/events';
import { useChatContext, useFirstLiveMessageId } from '~/app/chat/ChatContext';
import { getVisibleChatFeed } from '~/common/chat/chatFeed';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { useBlockedContent } from '~/modules/chat/blocked-content/useBlockedContent';

interface ChatListProps {
  items: ChatFeedItem[];
  activeRowKey: string | null;
  scrollerRef: RefObject<HTMLDivElement | null>;
  paused: boolean;
  pauseId: number;
  pausedScrollTop: number;
}

const DefaultRowHeight = 32;
const OverscanPx = 640;
const ScrollSyncThresholdPx = 120;
const FallbackViewportHeight = 760;

// WeakMaps keyed by immutable ChatFeedItem let GC reclaim old entries automatically.
const itemHeightCache = new WeakMap<ChatFeedItem, number>();
const itemSequenceMap = new WeakMap<ChatFeedItem, number>();
let nextItemSequence = 0;

function getItemHeight(item: ChatFeedItem): number {
  return itemHeightCache.get(item) ?? DefaultRowHeight;
}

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
  activeRowKey,
  scrollerRef,
  paused,
  pauseId,
  pausedScrollTop,
}: ChatListProps): React.JSX.Element {
  const { moderation, timeline, isVod, settings } = useChatContext();
  const moderationEvents = useToggleSetting('moderation-events');
  const isBlocked = useBlockedContent(settings.emotes);
  const showModerationState = moderation.access.canModerate || moderationEvents;
  const firstLiveMessageId = useFirstLiveMessageId(timeline);
  const listRef = useRef<HTMLDivElement>(null);
  const [clientHeight, setClientHeight] = useState(FallbackViewportHeight);
  const [scrolledState, setScrolledState] = useState<{ pauseId: number; top: number } | null>(null);

  // Use the exact pause scrollTop on the first paused frame so visible rows never unmount and flash.
  const effectiveScrollTop = paused ? (scrolledState?.pauseId === pauseId ? scrolledState.top : pausedScrollTop) : 0;

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    let frame = 0;
    const syncHeight = (): void => {
      frame = 0;
      const nextHeight = scroller.clientHeight || FallbackViewportHeight;
      setClientHeight((current) => (current === nextHeight ? current : nextHeight));
    };

    const scheduleHeightSync = (): void => {
      if (!frame) frame = requestAnimationFrame(syncHeight);
    };

    syncHeight();

    const resizeObserver = new ResizeObserver(scheduleHeightSync);
    resizeObserver.observe(scroller);

    const onPausedScroll = (): void => {
      const nextTop = scroller.scrollTop;
      setScrolledState((current) => {
        const baseline = current?.pauseId === pauseId ? current.top : pausedScrollTop;
        if (nextTop === 0 && baseline !== 0) return { pauseId, top: 0 };
        return Math.abs(nextTop - baseline) >= ScrollSyncThresholdPx ? { pauseId, top: nextTop } : current;
      });
    };

    if (paused) scroller.addEventListener('scroll', onPausedScroll, { passive: true });

    return (): void => {
      resizeObserver.disconnect();
      if (paused) scroller.removeEventListener('scroll', onPausedScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [pauseId, paused, pausedScrollTop, scrollerRef]);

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
  }, [clientHeight, effectiveScrollTop, paused, visibleItems]);

  // Measure mounted rows in a single read pass and keep paused reading position steady when above-fold rows grow.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const scroller = scrollerRef.current;
    const scrollTop = paused && scroller ? scroller.scrollTop : 0;
    const { startIndex, endIndex, topSpacer } = windowLayout;

    const rows = list.children;
    const offset = topSpacer > 0 ? 1 : 0;
    let cursor = topSpacer;
    let scrollAdjustment = 0;

    for (let index = startIndex; index < endIndex; index++) {
      const item = visibleItems[index];
      const element = rows[offset + (index - startIndex)] as HTMLElement | undefined;
      if (!item || !element) break;
      const measured = element.offsetHeight;
      if (measured > 0) {
        const previous = getItemHeight(item);
        if (Math.abs(measured - previous) >= 1) {
          itemHeightCache.set(item, measured);
          if (paused && cursor < scrollTop) {
            scrollAdjustment += measured - previous;
          }
        }
        cursor += measured;
      } else {
        cursor += getItemHeight(item);
      }
    }

    if (paused && scroller && scrollAdjustment !== 0) {
      scroller.scrollTop = Math.max(0, scroller.scrollTop + scrollAdjustment);
    }
  }, [paused, scrollerRef, visibleItems, windowLayout]);

  const renderedItems = visibleItems.slice(windowLayout.startIndex, windowLayout.endIndex);

  return (
    <div ref={listRef} className="zenx-chat-list" data-vod={isVod || undefined}>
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
