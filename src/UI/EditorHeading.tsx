import type { ReactNode } from 'react';

interface EditorHeadingProps {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}

export function EditorHeading({ title, description, children }: EditorHeadingProps): React.JSX.Element {
  return (
    <div className="zenx-editor-panel-heading">
      <div>
        <span className="zenx-editor-panel-title">{title}</span>
        {description && <span className="zenx-editor-panel-description">{description}</span>}
      </div>
      {children}
    </div>
  );
}
