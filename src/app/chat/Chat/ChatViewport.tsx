import { memo, useMemo, useRef } from 'react';
import { ChatHoverTooltip } from '~/app/chat/Chat/ChatHoverTooltip';
import { ChatList } from '~/app/chat/Chat/ChatList';
import { ChatScrollbar } from '~/app/chat/Chat/ChatScrollbar';
import { ChatScrollButton } from '~/app/chat/Chat/ChatScrollButton';
import { ChatStatus } from '~/app/chat/Chat/ChatStatus';
import {
  ChatDisplayContext,
  getKicksMessage,
  useChatContext,
  useChatItems,
  useFirstLiveMessageId,
  useOptionalChatDisplay,
} from '~/app/chat/ChatContext';
import { getVisibleChatFeed, retainChatItems } from '~/common/chat/chatFeed';
import { useModuleSetting, useToggleSetting } from '~/composables/useModuleSetting';
import { useChatScroll } from '~/composables/useChatScroll';
import { useBlockedContent } from '~/modules/chat/blocked-content/useBlockedContent';
import {
  getKicksDisplay,
  KicksLargeGiftsSettingId,
  KicksSmallGiftsSettingId,
} from '~/modules/chat/kicks-appearance/kicksAppearance';
import type { ChatFeedItem } from '~/types/events';

export const ChatViewport = memo(function ChatViewport(): React.JSX.Element {
  const { state, timeline, settings, moderation, loadPreviousReplayMessages, replayVideo } = useChatContext();
  const baseDisplay = useOptionalChatDisplay();
  const showEmoteTooltipImages = useToggleSetting('emote-tooltips', true);
  const moderationEvents = useToggleSetting('moderation-events');
  const showModerationState = moderation.access.canModerate || moderationEvents;
  const smallGifts = getKicksDisplay(useModuleSetting(KicksSmallGiftsSettingId));
  const largeGifts = getKicksDisplay(useModuleSetting(KicksLargeGiftsSettingId));
  const hideSmall = smallGifts === 'hidden';
  const hideLarge = largeGifts === 'hidden';
  const isBlocked = useBlockedContent(settings.emotes);
  const firstLiveMessageId = useFirstLiveMessageId(timeline);
  const items = useChatItems(timeline);
  const contentRef = useRef<HTMLDivElement>(null);

  const rollingItems = useMemo(
    () => (state.replaySource ? items : retainChatItems(items, settings.performance.historyLimit)),
    [items, settings.performance.historyLimit, state.replaySource],
  );
  const {
    items: displayedItems,
    scroller,
    listRef,
    onScroll,
    onScrollbarDragChange,
    pendingCount: pending,
    paused,
    pauseId,
    pausedScrollTop,
    resume,
  } = useChatScroll(
    rollingItems,
    state.replaySource ? loadPreviousReplayMessages : undefined,
    settings.performance.catchUpDuration,
    replayVideo,
  );

  // Keep raw pause and replay anchors intact. Filter both the displayed rows and pending arrivals.
  const filterFeed = useMemo(() => {
    const blockedGifts = new WeakMap<ChatFeedItem, boolean>();
    return (source: ChatFeedItem[]): ChatFeedItem[] => {
      const feed = getVisibleChatFeed(source, showModerationState);
      if (isBlocked.empty && !hideSmall && !hideLarge) return feed;
      return feed.filter((item) => {
        if (item.kind === 'message') return isBlocked.empty || !isBlocked(item.message);
        const { event } = item;
        if (event.kind !== 'kicks') return true;
        if (event.amount < 500 ? hideSmall : hideLarge) return false;
        if (isBlocked.empty) return true;
        let blocked = blockedGifts.get(item);
        if (blocked === undefined) {
          blocked = isBlocked(getKicksMessage(event));
          blockedGifts.set(item, blocked);
        }
        return !blocked;
      });
    };
  }, [hideLarge, hideSmall, isBlocked, showModerationState]);
  const visibleItems = useMemo(() => filterFeed(displayedItems), [displayedItems, filterFeed]);
  const pendingCount = useMemo(() => {
    if (!pending) return 0;
    if (rollingItems.at(-pending - 1) === displayedItems.at(-1)) {
      return filterFeed(rollingItems.slice(-pending)).length;
    }
    // After the pause anchor is evicted, retained items can also be interleaved with replacements.
    const retained = new Set(displayedItems);
    return filterFeed(rollingItems.filter((item) => !retained.has(item))).length;
  }, [displayedItems, filterFeed, pending, rollingItems]);
  const firstVisibleLiveMessageId = useMemo(() => {
    if (!firstLiveMessageId || state.replaySource) return null;
    let reachedLive = false;
    for (const item of displayedItems) {
      if (item.kind !== 'message') continue;
      if (item.id === firstLiveMessageId) reachedLive = true;
      if (reachedLive && (isBlocked.empty || !isBlocked(item.message))) return item.id;
    }
    return null;
  }, [displayedItems, firstLiveMessageId, isBlocked, state.replaySource]);

  const viewportDisplay = useMemo(
    () => (baseDisplay ? { ...baseDisplay, delegatedTooltips: true, kicks: { smallGifts, largeGifts } } : null),
    [baseDisplay, smallGifts, largeGifts],
  );

  const content = (
    <div ref={contentRef} className="zenx-chat-content">
      <div ref={scroller} className="zenx-chat-scroller" onScroll={onScroll}>
        <div id="zenx-chat-message-wrapper" className="zenx-chat-message-wrapper">
          {state.chatroomId && (
            <ChatList
              items={visibleItems}
              showModerationState={showModerationState}
              firstVisibleLiveMessageId={firstVisibleLiveMessageId}
              listRef={listRef}
              scrollerRef={scroller}
              paused={paused}
              pauseId={pauseId}
              pausedScrollTop={pausedScrollTop}
            />
          )}
        </div>
      </div>
      <ChatScrollbar containerRef={contentRef} scrollerRef={scroller} onDragChange={onScrollbarDragChange} />
      <ChatStatus loading={state.loading} error={state.error} connection={state.connectionStatus} />
      <ChatScrollButton pendingCount={pendingCount} visible={paused} onResume={resume} />
      <ChatHoverTooltip containerRef={contentRef} showEmoteImages={showEmoteTooltipImages} />
    </div>
  );

  return viewportDisplay ? <ChatDisplayContext value={viewportDisplay}>{content}</ChatDisplayContext> : content;
});
