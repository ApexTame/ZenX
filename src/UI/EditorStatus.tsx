interface EditorStatusProps {
  ready: boolean;
  error: string | null;
  loadingLabel?: string;
}

export function EditorStatus({
  ready,
  error,
  loadingLabel = 'Loading your settings…',
}: EditorStatusProps): React.JSX.Element | null {
  if (error) return <span role="alert">{error}</span>;
  return ready ? null : <span role="status">{loadingLabel}</span>;
}
