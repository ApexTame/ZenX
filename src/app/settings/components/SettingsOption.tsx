import type { ReactNode } from 'react';
import type { SettingsModule } from '~/app/settings/settings';
import { getModuleAnchorId } from '~/app/settings/settings';
import { UpdateDot } from '~/app/settings/components/UpdateDot';

interface SettingsOptionProps {
  module: SettingsModule;
  notice: boolean;
  reset?: ReactNode;
  children: ReactNode;
}

export function SettingsOption({ module, notice, reset, children }: SettingsOptionProps): React.JSX.Element {
  return (
    <div id={getModuleAnchorId(module.id)} className="zenx-settings-option" tabIndex={-1}>
      <div className="zenx-settings-option-label">
        <div className="zenx-settings-option-title">
          <span className="zenx-settings-option-name">{module.label}</span>
          {reset}
          {notice && <UpdateDot />}
        </div>
        <span>{module.description}</span>
      </div>
      {children}
    </div>
  );
}
