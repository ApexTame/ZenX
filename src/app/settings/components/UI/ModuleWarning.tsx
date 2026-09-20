import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import AlertIcon from '~/assets/Icons/ChatIcons/AlertIcon';
import type { ModuleEnableWarning } from '~/modules/moduleDefinition';

interface ModuleWarningProps {
  warning: ModuleEnableWarning;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ModuleWarning({ warning, onCancel, onConfirm }: ModuleWarningProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    dialog.showModal();
    dialog.focus({ preventScroll: true });
    return (): void => dialog.close();
  }, []);

  const portalTarget = document.getElementById('zenx-settings-root') ?? document.body;

  return createPortal(
    <dialog
      ref={dialogRef}
      className="zenx-settings-warning"
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event): void => {
        event.preventDefault();
        onCancel();
      }}
    >
      <div className="zenx-settings-warning-heading">
        <AlertIcon aria-hidden="true" />
        <h3 id={titleId}>{warning.title}</h3>
      </div>

      <div id={descriptionId} className="zenx-settings-warning-content">
        <p>{warning.description}</p>

        {warning.note ? <p className="note">{warning.note}</p> : null}
      </div>

      <div className="zenx-settings-warning-actions">
        <button onClick={onCancel}>Cancel</button>
        <button onClick={onConfirm}>{warning.confirmLabel ?? 'Enable'}</button>
      </div>
    </dialog>,
    portalTarget,
  );
}
