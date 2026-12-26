import type { ReactNode } from 'react';
import { EditorActions } from '~/UI/EditorActions';
import { EditorHeading } from '~/UI/EditorHeading';
import { EditorStatus } from '~/UI/EditorStatus';

interface EditorPanelProps {
  variant?: 'panel' | 'plain';
  className?: string;
  title?: ReactNode;
  description?: ReactNode;
  headerAction?: ReactNode;
  ready?: boolean;
  error?: string | null;
  actions?: ReactNode;
  onDone?: () => void;
  doneTone?: 'default' | 'primary';
  doneDisabled?: boolean;
  children: ReactNode;
}

export function EditorPanel({
  variant = 'panel',
  className,
  title,
  description,
  headerAction,
  ready,
  error,
  actions,
  onDone,
  doneTone = 'default',
  doneDisabled = false,
  children,
}: EditorPanelProps): React.JSX.Element {
  const classes = ['zenx-editor', variant === 'panel' ? 'zenx-editor-panel' : '', className].filter(Boolean).join(' ');
  const showHeading = title !== undefined || description !== undefined || headerAction !== undefined;
  const showStatus = ready !== undefined || error !== undefined;
  const showFooter = actions !== undefined || onDone !== undefined;

  return (
    <div className={classes}>
      {showHeading ? (
        <EditorHeading title={title} description={description}>
          {headerAction}
        </EditorHeading>
      ) : null}
      {children}
      {showStatus ? <EditorStatus ready={ready ?? true} error={error ?? null} /> : null}
      {showFooter ? (
        <EditorActions>
          {actions}
          {onDone ? (
            <button
              type="button"
              className="zenx-editor-button"
              data-primary={doneTone === 'primary' || undefined}
              disabled={doneDisabled}
              onClick={onDone}
            >
              Done
            </button>
          ) : null}
        </EditorActions>
      ) : null}
    </div>
  );
}
