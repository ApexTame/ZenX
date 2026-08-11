interface LinkTokenProps {
  url: string;
  content: string;
}

export function LinkToken({ url, content }: LinkTokenProps): React.JSX.Element {
  return (
    <a className="zenx-chat-message-link" href={url} target="_blank" rel="noopener noreferrer">
      {content}
    </a>
  );
}
