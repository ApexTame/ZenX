import type { ReactNode } from 'react';

interface EditorHeadingProps {
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}

export function EditorHeading({ title, description, children }: EditorHeadingProps): React.JSX.Element {
  return (
    <div className="zenx-editor-heading">
      <div>
        <span className="zenx-editor-title">{title}</span>
        {description && <span className="zenx-editor-description">{description}</span>}
      </div>
      {children}
    </div>
  );
}
