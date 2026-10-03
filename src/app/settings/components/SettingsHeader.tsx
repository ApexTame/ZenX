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
      <span className="zenx-settings-header-logo">
        <ZenXIcon />
      </span>
      <button className="zenx-settings-header-close" aria-label="ZenX settings" onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  );
}
