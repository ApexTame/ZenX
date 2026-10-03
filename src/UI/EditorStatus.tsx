interface EditorStatusProps {
  ready: boolean;
  error: string | null;
}

export function EditorStatus({ ready, error }: EditorStatusProps): React.JSX.Element | null {
  if (error) return <span>{error}</span>;
  return ready ? null : <span>Loading your settings…</span>;
}
