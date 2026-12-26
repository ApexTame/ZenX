import { memo, useEffect, useState } from 'react';
import { SettingsOption } from '~/app/settings/components/SettingsOption';
import type { SettingsEditorModule } from '~/app/settings/settings';
import { useModuleDisabled } from '~/app/settings/useModuleDisabled';
import type { ModuleDefinition } from '~/modules/moduleDefinition';
import { log } from '~/lib/logger';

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
  const [hasData, setHasData] = useState<boolean | null>(() => editorDataCache.get(module.id) ?? false);
  const conditionDisabled = useModuleDisabled(module, definitions);
  const disabled = parentDisabled || conditionDisabled;

  useEffect(() => {
    const readHasData = module.hasData;
    if (!readHasData) return;
    let active = true;
    let revision = 0;
    const update = (): void => {
      const currentRevision = ++revision;
      readHasData().then(
        (value) => {
          if (!active || currentRevision !== revision) return;
          editorDataCache.set(module.id, value);
          setHasData(value);
        },
        (error: unknown) => {
          if (!active || currentRevision !== revision) return;
          setHasData(editorDataCache.get(module.id) ?? null);
          log.warn(`Could not check editor data: ${module.id}`, error);
        },
      );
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
      <button type="button" className="zenx-editor-button" disabled={disabled} onClick={() => onOpen(module)}>
        {module.buttonLabel ?? (hasData === null ? 'Manage' : hasData ? 'Edit' : 'Add')}
      </button>
    </SettingsOption>
  );
});
