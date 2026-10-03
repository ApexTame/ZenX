import type { ReactNode } from 'react';
import { Tooltip } from '~/UI/Tooltip';

interface ChatBadgeProps {
  label: string;
  tooltip: string;
  imageUrl?: string | null;
  imageSet?: string;
  children?: ReactNode;
}

export function ChatBadge({ label, tooltip, imageUrl, imageSet, children }: ChatBadgeProps): React.JSX.Element {
  return (
    <Tooltip content={tooltip} variant="chat">
      <span className="zenx-chat-badge">
        {imageUrl ? (
          <img className="zenx-chat-badge-image" src={imageUrl} srcSet={imageSet} alt={label} />
        ) : (
          (children ?? <span className="zenx-chat-badge-text">{label.slice(0, 1).toUpperCase()}</span>)
        )}
      </span>
    </Tooltip>
  );
}
