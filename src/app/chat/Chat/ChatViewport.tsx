import { memo, useMemo, useRef } from 'react';
import { ChatHoverTooltip } from '~/app/chat/Chat/ChatHoverTooltip';
import { ChatList } from '~/app/chat/Chat/ChatList';
import { ChatScrollbar } from '~/app/chat/Chat/ChatScrollbar';
import { ChatScrollButton } from '~/app/chat/Chat/ChatScrollButton';
import { ChatStatus } from '~/app/chat/Chat/ChatStatus';
import { ChatDisplayContext, useChatContext, useChatItems, useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { retainChatItems } from '~/common/chat/chatFeed';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { useChatScroll } from '~/composables/useChatScroll';

export const ChatViewport = memo(function ChatViewport(): React.JSX.Element {
  const { state, timeline, settings, loadPreviousReplayMessages, replayVideo } = useChatContext();
  const baseDisplay = useOptionalChatDisplay();
  const showEmoteTooltipImages = useToggleSetting('emote-tooltips', true);
  const items = useChatItems(timeline);
  const contentRef = useRef<HTMLDivElement>(null);

  const rollingItems = useMemo(
    () => (state.replaySource ? items : retainChatItems(items, settings.performance.historyLimit)),
    [items, settings.performance.historyLimit, state.replaySource],
  );
  const {
    items: visibleItems,
    scroller,
    listRef,
    onScroll,
    onScrollbarDragChange,
    pendingCount,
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

  const viewportDisplay = useMemo(
    () => (baseDisplay ? { ...baseDisplay, delegatedTooltips: true } : null),
    [baseDisplay],
  );

  const content = (
    <div ref={contentRef} className="zenx-chat-content">
      <div ref={scroller} className="zenx-chat-scroller" onScroll={onScroll}>
        <div id="zenx-chat-message-wrapper" className="zenx-chat-message-wrapper">
          {state.chatroomId && (
            <ChatList
              items={visibleItems}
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
