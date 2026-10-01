import { useMemo, useRef } from 'react';
import { ChatList } from '~/app/chat/Chat/ChatList';
import { ChatScrollButton } from '~/app/chat/Chat/ChatScrollButton';
import { ChatStatus } from '~/app/chat/Chat/ChatStatus';
import { useChatContext, useChatItems } from '~/app/chat/ChatContext';
import { retainChatItems } from '~/common/chat/chatFeed';
import { useChatScroll } from '~/composables/useChatScroll';
import { useCustomScrollbar } from '~/composables/useCustomScrollbar';

export function ChatViewport(): React.JSX.Element {
  const { state, timeline, settings, loadPreviousReplayMessages, replayVideo } = useChatContext();
  const items = useChatItems(timeline);
  const rollingItems = useMemo(
    () => (state.replaySource ? items : retainChatItems(items, settings.performance.historyLimit)),
    [items, settings.performance.historyLimit, state.replaySource],
  );
  const {
    items: visibleItems,
    scroller,
    onScroll,
    pendingCount,
    paused,
    resume,
  } = useChatScroll(
    rollingItems,
    state.replaySource ? loadPreviousReplayMessages : undefined,
    state.replaySource ? 0 : settings.performance.catchUpDuration,
    replayVideo,
  );
  const scrollbar = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  useCustomScrollbar(scroller, scrollbar, thumb);

  return (
    <div className="zenx-chat-content">
      <div ref={scroller} className="zenx-chat-scroller" onScroll={onScroll}>
        <div id="zenx-message-container" className="zenx-message-container">
          {!state.loading && state.chatroomId && <ChatList items={visibleItems} />}
        </div>
      </div>
      <div ref={scrollbar} className="zenx-scrollbar" aria-hidden="true">
        <div ref={thumb} className="zenx-scrollbar-thumb" />
      </div>
      <ChatStatus loading={state.loading} error={state.error} connection={state.connectionStatus} />
      <ChatScrollButton pendingCount={pendingCount} visible={paused} onResume={resume} />
    </div>
  );
}
