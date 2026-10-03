import type { ReactNode } from 'react';

interface EditorActionsProps {
  className?: string;
  children: ReactNode;
}

export function EditorActions({ className, children }: EditorActionsProps): React.JSX.Element {
  return <div className={`zenx-editor-actions${className ? ` ${className}` : ''}`}>{children}</div>;
}
