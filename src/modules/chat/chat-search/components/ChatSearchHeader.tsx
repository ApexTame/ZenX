import type { PointerEventHandler } from 'react';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import EyeIcon from '~/assets/Icons/ControlIcons/EyeIcon';
import EyeSlashIcon from '~/assets/Icons/ControlIcons/EyeSlashIcon';
import { Tooltip } from '~/UI/Tooltip';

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
    <div className="zenx-search-header" onPointerDown={onDrag}>
      <ZenXIcon aria-hidden="true" />
      <span className="title">Stream Search</span>
      <Tooltip content={transparent ? 'Opaque' : 'Transparent'}>
        <button
          type="button"
          data-active={transparent || undefined}
          aria-label="Toggle window transparency"
          aria-pressed={transparent}
          onClick={onToggleTransparency}
        >
          {transparent ? <EyeSlashIcon aria-hidden="true" /> : <EyeIcon aria-hidden="true" />}
        </button>
      </Tooltip>
      <Tooltip content="Close">
        <button type="button" aria-label="Close" onClick={onClose}>
          <CloseIcon aria-hidden="true" />
        </button>
      </Tooltip>
    </div>
  );
}
