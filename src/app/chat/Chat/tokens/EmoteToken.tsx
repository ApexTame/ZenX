import { Tooltip } from '~/app/settings/components/Tooltip';
import { useChatFeature } from '~/composables/useChatFeature';

interface EmoteTokenProps {
  id: string;
  name: string;
  imageUrl?: string;
  zeroWidth?: boolean;
  provider?: string;
  setName?: string;
}

export function EmoteToken({
  id,
  name,
  imageUrl,
  zeroWidth = false,
  provider = 'Kick',
  setName,
}: EmoteTokenProps): React.JSX.Element {
  const showImage = useChatFeature('emoteTooltipImages');
  const source = imageUrl ?? `https://files.kick.com/emotes/${id}/fullsize`;

  return (
    <Tooltip
      variant="chat"
      content={
        showImage ? (
          <div className="zenx-emote-tooltip">
            <img className="zenx-emote-tooltip-preview" src={source} alt="" />
            <span className="zenx-emote-tooltip-name">{name}</span>
            <span>{provider}</span>
            {setName && <span>{setName}</span>}
          </div>
        ) : (
          name
        )
      }
    >
      <span className={`zenx-chat-emote-wrap${zeroWidth ? ' zero-width' : ''}`}>
        <img className="zenx-chat-emote" src={source} alt={name} />
      </span>
    </Tooltip>
  );
}
