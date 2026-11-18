import type { PointerEventHandler } from 'react';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';

interface SettingsHeaderProps {
  onClose: () => void;
  onPointerDown: PointerEventHandler<HTMLElement>;
}

export default function SettingsHeader({ onClose, onPointerDown }: SettingsHeaderProps): React.JSX.Element {
  return (
    <div className="zenx-settings-header" onPointerDown={onPointerDown}>
      <div className="zenx-settings-header-brand">
        <ZenXIcon aria-hidden="true" />
      </div>
      <button type="button" className="zenx-settings-header-close" aria-label="Close ZenX settings" onClick={onClose}>
        <CloseIcon aria-hidden="true" />
      </button>
    </div>
  );
}
