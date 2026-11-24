interface ChatScrollButtonProps {
  pendingCount: number;
  visible: boolean;
  onResume: () => void;
}

export function ChatScrollButton({ pendingCount, visible, onResume }: ChatScrollButtonProps): React.JSX.Element | null {
  if (!visible) return null;

  const label = pendingCount === 1 ? '1 new message' : `${pendingCount} new messages`;

  return (
    <button className="zenx-chat-scroll-button" onClick={onResume}>
      {pendingCount > 0 ? label : 'Resume chat'}
    </button>
  );
}
