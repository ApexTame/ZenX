import { createPortal } from 'react-dom';
import type { SearchSessionSnapshot, SearchTab } from '~/modules/chat/chat-search/core/searchTypes';
import type { CopyNotice } from '~/modules/chat/chat-search/hooks/useSearchPanel';
import type { VodTranscriptState } from '~/modules/chat/chat-search/hooks/useVodTranscript';
import { Tooltip } from '~/UI/Tooltip';

interface ChatSearchFooterProps {
  channel: string;
  isVod: boolean;
  wholeVod: boolean;
  tab: SearchTab;
  hasFilter: boolean;
  snapshot: SearchSessionSnapshot;
  transcript: VodTranscriptState;
  onRetry: () => void;
}

export function ChatSearchFooter({
  channel,
  isVod,
  wholeVod,
  tab,
  hasFilter,
  snapshot,
  transcript,
  onRetry,
}: ChatSearchFooterProps): React.JSX.Element {
  const { results } = snapshot;
  const isTranscript = tab === 'transcript';
  const complete = snapshot.range !== null && !snapshot.loading && !snapshot.limitReached && !snapshot.error;
  const countLabel = `${results.indexed.toLocaleString()} ${results.indexed === 1 ? 'message' : 'messages'}`;
  const showMatchCount = tab === 'search' && hasFilter && results.indexed > 0 && !results.error;
  const hasTranscriptQuery = Boolean(transcript.query.trim());
  const transcriptPercent = Math.min(99, Math.max(0, Math.floor(transcript.progress * 100)));

  return (
    <div className="zenx-search-footer">
      <span className="channel-info">
        {channel} · {isVod ? 'VOD' : 'Live'}
        {!isTranscript && snapshot.limitReached && ' · Message limit reached'}
        {!isTranscript && snapshot.error && ' · Could not load chat'}
        {isTranscript && isVod && transcript.activeTrack && ` · ${transcript.activeTrack.name} captions`}
        {isTranscript && isVod && transcript.error && ' · Could not load transcript'}
      </span>
      <div className="footer-meta">
        {isTranscript && isVod && transcript.chunkCount > 0 && (
          <span className="result-count">
            {hasTranscriptQuery && transcript.viewMode === 'sections' ? (
              <>
                {transcript.visibleSections.length.toLocaleString()} of {transcript.sections.length.toLocaleString()}{' '}
                {transcript.sections.length === 1 ? 'section' : 'sections'}
              </>
            ) : hasTranscriptQuery ? (
              <>
                {transcript.matches.length.toLocaleString()} {transcript.matches.length === 1 ? 'match' : 'matches'}
                {transcript.indexing && ` · ${transcriptPercent}%`}
              </>
            ) : transcript.viewMode === 'sections' && transcript.sections.length > 0 ? (
              <>
                {transcript.sections.length.toLocaleString()}{' '}
                {transcript.sections.length === 1 ? 'section' : 'sections'}
                {transcript.fromCache && ' · cached'}
              </>
            ) : (
              <>
                {transcript.chunkCount.toLocaleString()} {transcript.chunkCount === 1 ? 'line' : 'lines'}
                {transcript.indexing && ` · ${transcriptPercent}%`}
                {!transcript.indexing && transcript.fromCache && ' · cached'}
              </>
            )}
          </span>
        )}
        {!isTranscript && tab !== 'users' && (isVod || results.indexed > 0) && (
          <Tooltip
            content={
              isVod && complete ? (wholeVod ? 'Total messages in this VOD' : 'Total messages in this range') : null
            }
          >
            <span className="result-count">
              {showMatchCount ? (
                <>
                  {results.total.toLocaleString()} of {countLabel}
                </>
              ) : (
                <>
                  {countLabel}
                  {isVod && !complete && ' loaded'}
                </>
              )}
            </span>
          </Tooltip>
        )}
        {(isTranscript ? Boolean(transcript.error) : Boolean(snapshot.error)) && (
          <button type="button" onClick={isTranscript ? transcript.retry : onRetry}>
            Retry
          </button>
        )}
      </div>
    </div>
  );
}

interface ChatSearchCopyNoticeProps {
  notice: CopyNotice | null;
  pageDocument: Document;
}

export function ChatSearchCopyNotice({ notice, pageDocument }: ChatSearchCopyNoticeProps): React.JSX.Element | null {
  if (!notice) return null;

  return createPortal(
    <div className="zenx-search-toast" style={{ left: notice.x, top: notice.y }}>
      {notice.text}
    </div>,
    pageDocument.body,
  );
}
