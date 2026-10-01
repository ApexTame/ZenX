interface ChatSearchLoadingProps {
  progress: number;
  indexed: number;
  error: string | null;
}

export function ChatSearchLoading({ progress, indexed, error }: ChatSearchLoadingProps): React.JSX.Element {
  const percent = Math.min(99, Math.max(0, Math.floor(progress * 100)));
  return (
    <div className="zenx-chat-search-loading" aria-live="polite">
      <div className="zenx-chat-search-loading-title">
        <span>{error ? 'Could not load VOD chat' : 'Loading VOD chat'}</span>
        <span>{percent}%</span>
      </div>
      <div className="zenx-chat-search-progress">
        <div style={{ transform: `scaleX(${percent / 100})` }} />
      </div>
      <span>{error ? 'Retry to continue loading.' : `${indexed.toLocaleString()} messages loaded`}</span>
    </div>
  );
}
