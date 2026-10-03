import type { ReactNode } from 'react';

interface EditorHeadingProps {
  title: ReactNode;
  description?: ReactNode;
  className?: string;
  children?: ReactNode;
}

export function EditorHeading({ title, description, className, children }: EditorHeadingProps): React.JSX.Element {
  return (
    <div className={`zenx-editor-panel-heading${className ? ` ${className}` : ''}`}>
      <div>
        <span className="zenx-editor-panel-title">{title}</span>
        {description && <span className="zenx-editor-panel-description">{description}</span>}
      </div>
      {children}
    </div>
  );
}
