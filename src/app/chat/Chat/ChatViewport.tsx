import { memo, useCallback, useMemo, useRef, useState } from 'react';
import type { FocusEvent, PointerEvent } from 'react';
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
  const [activeRowKey, setActiveRowKey] = useState<string | null>(null);

  const rollingItems = useMemo(
    () => (state.replaySource ? items : retainChatItems(items, settings.performance.historyLimit)),
    [items, settings.performance.historyLimit, state.replaySource],
  );
  const {
    items: visibleItems,
    scroller,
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

  const activateFromTarget = useCallback((target: EventTarget | null): void => {
    if (!(target instanceof Element)) return;
    const row = target.closest<HTMLElement>('.zenx-message[data-row-key]');
    const nextKey = row?.dataset.rowKey ?? null;
    setActiveRowKey((current) => (current === nextKey ? current : nextKey));
  }, []);

  const handlePointerOver = useCallback(
    (event: PointerEvent<HTMLDivElement>): void => activateFromTarget(event.target),
    [activateFromTarget],
  );

  const handlePointerLeave = useCallback((): void => {
    const scrollerEl = scroller.current;
    const active = document.activeElement;
    if (scrollerEl && active instanceof Element && scrollerEl.contains(active) && active.matches(':focus-visible'))
      return;
    setActiveRowKey((current) => (current === null ? current : null));
  }, [scroller]);

  const handleFocus = useCallback(
    (event: FocusEvent<HTMLDivElement>): void => {
      if (event.target instanceof Element && event.target.matches(':focus-visible')) activateFromTarget(event.target);
    },
    [activateFromTarget],
  );

  const handleBlur = useCallback(
    (event: FocusEvent<HTMLDivElement>): void => {
      const scrollerEl = scroller.current;
      if (scrollerEl && event.relatedTarget instanceof Node && scrollerEl.contains(event.relatedTarget)) return;
      setActiveRowKey((current) => (current === null ? current : null));
    },
    [scroller],
  );

  const content = (
    <div ref={contentRef} className="zenx-chat-content">
      <div
        ref={scroller}
        className="zenx-chat-scroller"
        onScroll={onScroll}
        onPointerOver={handlePointerOver}
        onPointerLeave={handlePointerLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
      >
        <div id="zenx-chat-message-wrapper" className="zenx-chat-message-wrapper">
          {state.chatroomId && (
            <ChatList
              items={visibleItems}
              activeRowKey={activeRowKey}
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
