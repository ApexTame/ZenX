import { useEffect, useState } from 'react';
import { SettingsOption } from '~/app/settings/components/SettingsOption';
import type { SettingsModule } from '~/app/settings/settings';

interface EditorControlProps {
  module: Extract<SettingsModule, { control: 'EDITOR' }>;
  notice: boolean;
  onOpen: (module: SettingsModule) => void;
}

export function EditorControl({ module, notice, onOpen }: EditorControlProps): React.JSX.Element {
  const [hasData, setHasData] = useState(false);

  useEffect(() => {
    let active = true;
    let revision = 0;
    const update = (): void => {
      const currentRevision = ++revision;
      void module.hasData().then((value) => {
        if (active && currentRevision === revision) setHasData(value);
      });
    };
    update();
    const unsubscribe = module.subscribe(update);
    return (): void => {
      active = false;
      unsubscribe();
    };
  }, [module]);

  return (
    <SettingsOption module={module} notice={notice}>
      <button className="zenx-settings-editor-button" onClick={() => onOpen(module)}>
        {hasData ? 'Edit' : 'Add'}
      </button>
    </SettingsOption>
  );
}
