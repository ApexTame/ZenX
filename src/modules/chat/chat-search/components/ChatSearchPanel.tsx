import { useCallback, useState } from 'react';
import { useDraggable } from '~/composables/useDraggable';
import { ChatSearchControls } from '~/modules/chat/chat-search/components/ChatSearchControls';
import { ChatSearchHeader } from '~/modules/chat/chat-search/components/ChatSearchHeader';
import { ChatSearchLoading } from '~/modules/chat/chat-search/components/ChatSearchLoading';
import { ChatSearchResults } from '~/modules/chat/chat-search/components/ChatSearchResults';
import { ChatSearchSidebar } from '~/modules/chat/chat-search/components/ChatSearchSidebar';
import { ChatSearchStats } from '~/modules/chat/chat-search/components/ChatSearchStats';
import { ChatSearchCopyNotice, ChatSearchFooter } from '~/modules/chat/chat-search/components/ChatSearchStatus';
import { ChatSearchTranscript } from '~/modules/chat/chat-search/components/ChatSearchTranscript';
import { ChatSearchUsers } from '~/modules/chat/chat-search/components/ChatSearchUsers';
import type { ChatSearchSession } from '~/modules/chat/chat-search/core/searchSession';
import type { SearchResults } from '~/modules/chat/chat-search/core/searchTypes';
import { useSearchPanel } from '~/modules/chat/chat-search/hooks/useSearchPanel';
import { useVodTranscript } from '~/modules/chat/chat-search/hooks/useVodTranscript';

interface ChatSearchPanelProps {
  session: ChatSearchSession;
  closing: boolean;
  onClose: () => void;
}

function getEmptyState(
  results: SearchResults,
  isVod: boolean,
  isClip: boolean,
): { title: string; description: string } | null {
  if (results.total || results.error) return null;
  if (results.indexed) {
    return {
      title: 'No matching messages',
      description: 'Try a different phrase, username, or emote name.',
    };
  }
  if (isClip) {
    return {
      title: 'No replay messages yet',
      description: 'Messages collected during clip playback will appear here.',
    };
  }
  return isVod
    ? {
        title: 'No messages in this range',
        description: 'Adjust the VOD time range to search another part of the broadcast.',
      }
    : {
        title: 'Waiting for chat messages…',
        description: 'New messages in this channel will appear here as they arrive.',
      };
}

export default function ChatSearchPanel({ session, closing, onClose }: ChatSearchPanelProps): React.JSX.Element {
  const search = useSearchPanel(session, closing);
  const transcript = useVodTranscript(search.tab === 'transcript', search.isVod, search.pageDocument);
  const [transparent, setTransparent] = useState(false);
  const { element, style, startDragging } = useDraggable({
    initialPosition: { x: Math.max(8, (window.innerWidth - 780) / 2), y: Math.max(8, (window.innerHeight - 560) / 2) },
    keepInViewport: true,
    viewportPadding: 8,
    closeOnOutside: false,
    onClose,
  });

  const toggleTransparency = useCallback((): void => {
    setTransparent((current) => !current);
  }, []);

  const { snapshot, query, range } = search;
  const { results } = snapshot;
  const canExport =
    search.tab === 'transcript' ? transcript.canExport : search.ready && results.total > 0 && !results.error;
  const handleExport = search.tab === 'transcript' ? transcript.exportTranscript : session.export;
  const hasFilter = Boolean(query.text || query.username.trim());
  const emptyState = getEmptyState(results, search.isVod, search.isClip);
  const resultsKey = `${query.text}\0${query.username}\0${query.newestFirst ? 1 : 0}\0${range.from}\0${range.to}`;

  const renderMainContent = (): React.JSX.Element => {
    if (search.tab === 'transcript') {
      return (
        <ChatSearchTranscript
          isVod={search.isVod}
          video={search.replayVideo}
          transcript={transcript}
          onSeek={search.seek}
          onCopy={search.copy}
        />
      );
    }

    if (search.tab === 'users') {
      return <ChatSearchUsers channel={search.channel} onCopy={search.copy} onSeek={search.seek} />;
    }

    if (search.tab === 'stats') {
      if (results.error)
        return (
          <div className="zenx-search-error" role="alert">
            {results.error}
          </div>
        );
      if (!search.ready) {
        return (
          <ChatSearchLoading
            progress={snapshot.progress}
            indexed={results.indexed}
            error={snapshot.error ?? results.error}
          />
        );
      }
      return (
        <div className="zenx-search-timeline">
          <ChatSearchStats results={results} emotes={search.emotes} onSelect={search.filterStat} />
        </div>
      );
    }

    return (
      <>
        <ChatSearchControls query={query} vod={search.vod} onChange={search.changeQuery} />
        {!range.valid && !snapshot.error && <span className="zenx-search-hint">Loading VOD timestamps…</span>}
        {results.error ? (
          <div className="zenx-search-error" role="alert">
            {results.error}
          </div>
        ) : search.ready ? (
          <ChatSearchResults
            key={resultsKey}
            total={results.total}
            start={results.start}
            newestFirst={query.newestFirst}
            orderRevision={results.orderRevision}
            messages={search.messages}
            context={search.context}
            selectedId={query.contextId}
            emotes={search.emotes}
            emptyState={emptyState}
            onWindow={session.setWindow}
            onContext={search.selectContext}
            onSeek={search.seek}
            onCopy={search.copy}
          />
        ) : (
          <ChatSearchLoading
            progress={snapshot.progress}
            indexed={results.indexed}
            error={snapshot.error ?? results.error}
          />
        )}
      </>
    );
  };

  return (
    <div
      ref={element}
      style={style}
      className="zenx-search"
      data-transparent={transparent || undefined}
      data-closing={closing || undefined}
    >
      <ChatSearchHeader
        transparent={transparent}
        onDrag={startDragging}
        onToggleTransparency={toggleTransparency}
        onClose={onClose}
      />
      <div className="zenx-search-body">
        <ChatSearchSidebar tab={search.tab} canExport={canExport} onTabChange={search.setTab} onExport={handleExport} />
        <div className="zenx-search-content">
          {renderMainContent()}
          <ChatSearchFooter
            channel={search.channel}
            isVod={search.isVod}
            isClip={search.isClip}
            wholeVod={search.wholeVod}
            tab={search.tab}
            hasFilter={hasFilter}
            snapshot={snapshot}
            transcript={transcript}
            onRetry={search.retry}
          />
        </div>
      </div>
      <ChatSearchCopyNotice notice={search.copyNotice} pageDocument={search.pageDocument} />
    </div>
  );
}
