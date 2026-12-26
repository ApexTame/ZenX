import type { ReactNode } from 'react';

interface EditorActionsProps {
  children: ReactNode;
}

export function EditorActions({ children }: EditorActionsProps): React.JSX.Element {
  return <div className="zenx-editor-actions">{children}</div>;
}
