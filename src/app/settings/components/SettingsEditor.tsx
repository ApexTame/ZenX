import ArrowLeftIcon from '~/assets/Icons/ControlIcons/ArrowLeftIcon';
import type { SettingsEditorModule } from '~/app/settings/settings';

interface SettingsEditorProps {
  module: SettingsEditorModule;
  onClose: () => void;
}

export function SettingsEditor({ module, onClose }: SettingsEditorProps): React.JSX.Element {
  const EditorContent = module.editor;

  return (
    <div className="zenx-settings-editor">
      <div className="zenx-settings-editor-heading">
        <button type="button" aria-label="Back to settings" ref={focusBack} onClick={onClose}>
          <ArrowLeftIcon aria-hidden="true" />
        </button>
        <div>
          <h2 className="zenx-settings-editor-title">{module.label}</h2>
          <span>{module.description}</span>
        </div>
      </div>
      <div className="zenx-settings-editor-content">
        <EditorContent onClose={onClose} />
      </div>
    </div>
  );
}

function focusBack(button: HTMLButtonElement | null): void {
  button?.focus({ preventScroll: true });
}
