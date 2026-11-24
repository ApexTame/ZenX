import { createPortal } from 'react-dom';
import type { SearchSessionSnapshot, SearchTab } from '~/modules/chat/chat-search/core/searchTypes';
import type { CopyNotice } from '~/modules/chat/chat-search/hooks/useSearchPanel';
import { Tooltip } from '~/UI/Tooltip';

interface ChatSearchFooterProps {
  channel: string;
  isVod: boolean;
  wholeVod: boolean;
  tab: SearchTab;
  hasFilter: boolean;
  snapshot: SearchSessionSnapshot;
  onRetry: () => void;
}

export function ChatSearchFooter({
  channel,
  isVod,
  wholeVod,
  tab,
  hasFilter,
  snapshot,
  onRetry,
}: ChatSearchFooterProps): React.JSX.Element {
  const { results } = snapshot;
  const complete = snapshot.range !== null && !snapshot.loading && !snapshot.limitReached && !snapshot.error;
  const countLabel = `${results.indexed.toLocaleString()} ${results.indexed === 1 ? 'message' : 'messages'}`;
  const showMatchCount = tab === 'search' && hasFilter && results.indexed > 0 && !results.error;

  return (
    <div className="zenx-search-footer">
      <span className="channel-info">
        {channel} · {isVod ? 'VOD' : 'Live'}
        {snapshot.limitReached && ' · Message limit reached'}
        {snapshot.error && ' · Could not load chat'}
      </span>
      <div className="footer-meta">
        {tab !== 'users' && (isVod || results.indexed > 0) && (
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
        {snapshot.error && (
          <button type="button" onClick={onRetry}>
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
