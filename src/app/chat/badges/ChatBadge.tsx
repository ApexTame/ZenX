import type { ReactNode } from 'react';
import { useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { Tooltip } from '~/UI/Tooltip';

interface ChatBadgeProps {
  label: string;
  tooltip: string;
  imageUrl?: string | null;
  imageSet?: string;
  children?: ReactNode;
}

export function ChatBadge({ label, tooltip, imageUrl, imageSet, children }: ChatBadgeProps): React.JSX.Element {
  const delegatedTooltips = Boolean(useOptionalChatDisplay()?.delegatedTooltips);
  const badge = (
    <span className="zenx-chat-badge" data-zenx-tip={delegatedTooltips ? tooltip : undefined}>
      {imageUrl ? (
        <img className="zenx-chat-badge-image" src={imageUrl} srcSet={imageSet} alt={label} decoding="async" />
      ) : (
        (children ?? <span className="zenx-chat-badge-text">{label.slice(0, 1).toUpperCase()}</span>)
      )}
    </span>
  );

  if (delegatedTooltips) return badge;

  return (
    <Tooltip content={tooltip} variant="chat">
      {badge}
    </Tooltip>
  );
}
