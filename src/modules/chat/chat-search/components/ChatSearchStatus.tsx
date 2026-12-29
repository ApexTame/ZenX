import { createPortal } from 'react-dom';
import type { SearchSessionSnapshot, SearchTab } from '~/modules/chat/chat-search/core/searchTypes';
import type { CopyNotice } from '~/modules/chat/chat-search/hooks/useSearchPanel';
import type { VodTranscriptState } from '~/modules/chat/chat-search/hooks/useVodTranscript';
import { Tooltip } from '~/UI/Tooltip';

interface ChatSearchEmptyProps {
  icon: React.ReactNode;
  title: string;
  status?: 'loading' | 'error';
  children?: React.ReactNode;
}

export function ChatSearchEmpty({ icon, title, status, children }: ChatSearchEmptyProps): React.JSX.Element {
  return (
    <div
      className="zenx-search-empty"
      data-error={status === 'error' ? '' : undefined}
      role={status === 'error' ? 'alert' : status === 'loading' ? 'status' : undefined}
    >
      <span className="empty-icon" data-loading={status === 'loading' ? '' : undefined} aria-hidden="true">
        {icon}
      </span>
      <span className="empty-title">{title}</span>
      {children !== undefined && <span className="empty-description">{children}</span>}
    </div>
  );
}

interface ChatSearchFooterProps {
  channel: string;
  isVod: boolean;
  isClip: boolean;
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
  isClip,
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

  return (
    <div className="zenx-search-footer">
      <span className="channel-info">
        {channel} · {isVod ? 'VOD' : isClip ? 'Clip' : 'Live'}
        {!isTranscript && snapshot.limitReached && ' · Message limit reached'}
        {!isTranscript && snapshot.error && ' · Could not load chat'}
        {isTranscript && isVod && transcript.activeTrack && ` · ${transcript.activeTrack.name} captions`}
        {isTranscript && isVod && transcript.error && ' · Could not load transcript'}
      </span>
      <div className="footer-meta">
        {isTranscript && isVod && transcript.chunkCount > 0 && (
          <span className="result-count">
            {transcript.hasQuery && transcript.viewMode === 'sections' ? (
              <>
                {transcript.visibleSections.length.toLocaleString()} of {transcript.sections.length.toLocaleString()}{' '}
                {transcript.sections.length === 1 ? 'section' : 'sections'}
              </>
            ) : transcript.hasQuery ? (
              <>
                {transcript.matches.length.toLocaleString()} {transcript.matches.length === 1 ? 'match' : 'matches'}
              </>
            ) : transcript.viewMode === 'sections' && transcript.sections.length > 0 ? (
              <>
                {transcript.sections.length.toLocaleString()}{' '}
                {transcript.sections.length === 1 ? 'section' : 'sections'}
              </>
            ) : (
              <>
                {transcript.chunkCount.toLocaleString()} {transcript.chunkCount === 1 ? 'line' : 'lines'}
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
        {(isTranscript ? Boolean(transcript.error) : tab !== 'users' && Boolean(snapshot.error || results.error)) && (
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
