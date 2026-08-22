import { ClipPreview } from '~/app/chat/Chat/tokens/ClipPreview';

interface LinkTokenProps {
  url: string;
  content: string;
  showClipPreview?: boolean;
}

export function LinkToken({ url, content, showClipPreview = false }: LinkTokenProps): React.JSX.Element {
  return (
    <>
      <a className="zenx-chat-message-link" href={url} target="_blank" rel="noopener noreferrer">
        {content}
      </a>
      {showClipPreview && <ClipPreview url={url} />}
    </>
  );
}
