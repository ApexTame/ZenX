import type { PointerEventHandler } from 'react';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import EyeIcon from '~/assets/Icons/ControlIcons/EyeIcon';
import EyeSlashIcon from '~/assets/Icons/ControlIcons/EyeSlashIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface ChatSearchHeaderProps {
  transparent: boolean;
  onDrag: PointerEventHandler<HTMLDivElement>;
  onToggleTransparency: () => void;
  onClose: () => void;
}

export function ChatSearchHeader({
  transparent,
  onDrag,
  onToggleTransparency,
  onClose,
}: ChatSearchHeaderProps): React.JSX.Element {
  return (
    <div className="zenx-chat-search-header" onPointerDown={onDrag}>
      <ZenXIcon />
      <span className="zenx-chat-search-title">Search</span>
      <Tooltip content={transparent ? 'Opaque window' : 'Transparent window'}>
        <button aria-label="Toggle window transparency" aria-pressed={transparent} onClick={onToggleTransparency}>
          {transparent ? <EyeSlashIcon aria-hidden="true" /> : <EyeIcon aria-hidden="true" />}
        </button>
      </Tooltip>
      <Tooltip content="Close search">
        <button aria-label="Close chat search" onClick={onClose}>
          <CloseIcon />
        </button>
      </Tooltip>
    </div>
  );
}
