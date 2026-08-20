import ArrowLeftIcon from '~/assets/Icons/ControlIcons/ArrowLeftIcon';
import type { SettingsModule } from '~/app/settings/settings';

interface SettingsEditorProps {
  module: SettingsModule;
  onClose: () => void;
}

export function SettingsEditor({ module, onClose }: SettingsEditorProps): React.JSX.Element {
  if (module.control !== 'EDITOR') return <></>;
  const EditorContent = module.editor;

  return (
    <div className="zenx-settings-editor">
      <div className="zenx-settings-editor-heading">
        <button aria-label="Back to settings" onClick={onClose}>
          <ArrowLeftIcon aria-hidden="true" />
        </button>
        <div>
          <span className="zenx-settings-editor-title">{module.label}</span>
          <span>{module.description}</span>
        </div>
      </div>
      <div className="zenx-settings-editor-content">
        <EditorContent onClose={onClose} />
      </div>
    </div>
  );
}
