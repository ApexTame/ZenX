import { createPortal } from 'react-dom';
import { Tooltip } from '~/UI/Tooltip';
import type { ChatSearchSnapshot } from '~/modules/chat/chat-search/chatSearchStore';

interface ChatSearchFooterProps {
  channel: string;
  isVod: boolean;
  wholeVod: boolean;
  snapshot: ChatSearchSnapshot;
  onRetry: () => void;
}

export function ChatSearchFooter({
  channel,
  isVod,
  wholeVod,
  snapshot,
  onRetry,
}: ChatSearchFooterProps): React.JSX.Element {
  const complete = snapshot.range !== null && !snapshot.loading && !snapshot.limitReached && !snapshot.error;

  return (
    <div className="zenx-chat-search-footer">
      <span className="zenx-chat-search-channel">
        {channel} · {isVod ? 'VOD' : 'Live'}
        {isVod && (
          <>
            {' · '}
            <Tooltip
              content={complete ? (wholeVod ? 'Total messages in this VOD' : 'Total messages in this range') : null}
            >
              <span>
                {snapshot.results.indexed.toLocaleString()} {snapshot.results.indexed === 1 ? 'message' : 'messages'}
                {!complete && ' loaded'}
              </span>
            </Tooltip>
          </>
        )}
        {snapshot.limitReached && ' · Message limit reached'}
        {snapshot.error && ' · Could not load chat'}
      </span>
      {snapshot.error && <button onClick={onRetry}>Retry</button>}
    </div>
  );
}

interface CopyNotice {
  x: number;
  y: number;
  text: string;
}

interface ChatSearchCopyNoticeProps {
  notice: CopyNotice | null;
  pageDocument: Document;
}

export function ChatSearchCopyNotice({ notice, pageDocument }: ChatSearchCopyNoticeProps): React.JSX.Element | null {
  if (!notice) return null;

  return createPortal(
    <div className="zenx-chat-search-copy-notice" style={{ left: notice.x, top: notice.y }}>
      {notice.text}
    </div>,
    pageDocument.body,
  );
}
