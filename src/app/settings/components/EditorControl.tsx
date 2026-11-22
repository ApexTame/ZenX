import { memo, useEffect, useState } from 'react';
import { SettingsOption } from '~/app/settings/components/SettingsOption';
import type { SettingsEditorModule } from '~/app/settings/settings';
import { useModuleDisabled } from '~/app/settings/useModuleDisabled';
import type { ModuleDefinition } from '~/modules/moduleDefinition';

interface EditorControlProps {
  module: SettingsEditorModule;
  definitions: Record<string, ModuleDefinition>;
  notice: boolean;
  parentDisabled?: boolean;
  onOpen: (module: SettingsEditorModule) => void;
}

const editorDataCache = new Map<string, boolean>();

export const EditorControl = memo(function EditorControl({
  module,
  definitions,
  notice,
  parentDisabled = false,
  onOpen,
}: EditorControlProps): React.JSX.Element {
  const [hasData, setHasData] = useState(() => editorDataCache.get(module.id) ?? false);
  const conditionDisabled = useModuleDisabled(module, definitions);
  const disabled = parentDisabled || conditionDisabled;

  useEffect(() => {
    const readHasData = module.hasData;
    if (!readHasData) return;
    let active = true;
    let revision = 0;
    const update = (): void => {
      const currentRevision = ++revision;
      void readHasData().then((value) => {
        editorDataCache.set(module.id, value);
        if (active && currentRevision === revision) setHasData(value);
      });
    };
    update();
    const unsubscribe = module.subscribe?.(update);
    return (): void => {
      active = false;
      unsubscribe?.();
    };
  }, [module]);

  return (
    <SettingsOption module={module} notice={notice}>
      <button type="button" className="zenx-settings-editor-button" disabled={disabled} onClick={() => onOpen(module)}>
        {module.buttonLabel ?? (hasData ? 'Edit' : 'Add')}
      </button>
    </SettingsOption>
  );
});
