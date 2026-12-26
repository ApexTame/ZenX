interface EditorStatusProps {
  ready: boolean;
  error: string | null;
}

export function EditorStatus({ ready, error }: EditorStatusProps): React.JSX.Element | null {
  if (error) return <span role="alert">{error}</span>;
  return ready ? null : <span role="status">Loading your settings…</span>;
}
