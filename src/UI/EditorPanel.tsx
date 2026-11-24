import type { ReactNode } from 'react';
import { EditorActions } from '~/UI/EditorActions';
import { EditorHeading } from '~/UI/EditorHeading';
import { EditorStatus } from '~/UI/EditorStatus';

export type EditorVariant = 'panel' | 'plain';
export type EditorDoneTone = 'default' | 'primary';

interface EditorPanelProps {
  variant?: EditorVariant;
  className?: string;
  title?: ReactNode;
  description?: ReactNode;
  headerAction?: ReactNode;
  ready?: boolean;
  error?: string | null;
  loadingLabel?: string;
  actions?: ReactNode;
  actionsClassName?: string;
  onDone?: () => void;
  doneLabel?: string;
  doneTone?: EditorDoneTone;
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
  loadingLabel,
  actions,
  actionsClassName,
  onDone,
  doneLabel = 'Done',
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
      {showStatus ? <EditorStatus ready={ready ?? true} error={error ?? null} loadingLabel={loadingLabel} /> : null}
      {showFooter ? (
        <EditorActions className={actionsClassName}>
          {actions}
          {onDone ? (
            <button
              type="button"
              className="zenx-settings-editor-button"
              data-primary={doneTone === 'primary' || undefined}
              disabled={doneDisabled}
              onClick={onDone}
            >
              {doneLabel}
            </button>
          ) : null}
        </EditorActions>
      ) : null}
    </div>
  );
}
