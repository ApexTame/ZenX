import { createPortal } from 'react-dom';
import type { ChatSearchSnapshot } from '~/modules/chat-search/chatSearchStore';

interface ChatSearchFooterProps {
  channel: string;
  isVod: boolean;
  snapshot: ChatSearchSnapshot;
  onRetry: () => void;
}

export function ChatSearchFooter({ channel, isVod, snapshot, onRetry }: ChatSearchFooterProps): React.JSX.Element {
  return (
    <div className="zenx-chat-search-footer">
      <span className="zenx-chat-search-channel">
        {channel} · {isVod ? 'VOD' : 'Live'}
        {isVod &&
          ` · ${snapshot.results.indexed.toLocaleString()} ${snapshot.results.indexed === 1 ? 'message' : 'messages'}`}
        {isVod && (snapshot.loading || snapshot.limitReached || snapshot.error) && ' loaded'}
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
