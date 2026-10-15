import { useEffect, useState } from 'react';
import { SettingsOption } from '~/app/settings/components/SettingsOption';
import type { SettingsModule } from '~/app/settings/settings';
import { useModuleDisabled } from '~/app/settings/useModuleDisabled';
import type { ModuleDefinition } from '~/modules/moduleDefinition';

interface EditorControlProps {
  module: Extract<SettingsModule, { control: 'EDITOR' }>;
  definitions: Record<string, ModuleDefinition>;
  notice: boolean;
  onOpen: (module: SettingsModule) => void;
}

export function EditorControl({ module, definitions, notice, onOpen }: EditorControlProps): React.JSX.Element {
  const [hasData, setHasData] = useState(false);
  const disabled = useModuleDisabled(module, definitions);

  useEffect(() => {
    const readHasData = module.hasData;
    if (!readHasData) return;
    let active = true;
    let revision = 0;
    const update = (): void => {
      const currentRevision = ++revision;
      void readHasData().then((value) => {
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
      <button className="zenx-settings-editor-button" disabled={disabled} onClick={() => onOpen(module)}>
        {module.buttonLabel ?? (hasData ? 'Edit' : 'Add')}
      </button>
    </SettingsOption>
  );
}
