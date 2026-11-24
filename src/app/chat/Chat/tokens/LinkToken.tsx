import { UrlPreview } from '~/modules/chat/clip-previews/components/UrlPreview';

interface LinkTokenProps {
  url: string;
  content: string;
  showUrlPreview?: boolean;
}

export function LinkToken({ url, content, showUrlPreview = false }: LinkTokenProps): React.JSX.Element {
  return (
    <>
      <a className="zenx-link-token" href={url} target="_blank" rel="noopener noreferrer">
        {content}
      </a>
      {showUrlPreview && <UrlPreview url={url} />}
    </>
  );
}
