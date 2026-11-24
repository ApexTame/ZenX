import { useOptionalChatDisplay } from '~/app/chat/ChatContext';
import { useToggleSetting } from '~/composables/useModuleSetting';
import { Tooltip } from '~/UI/Tooltip';

interface EmoteTokenProps {
  id: string;
  name: string;
  imageUrl?: string;
  zeroWidth?: boolean;
  provider?: string;
  setName?: string;
}

function EmoteTooltipToken({
  name,
  source,
  zeroWidth,
  provider,
  setName,
}: {
  name: string;
  source: string;
  zeroWidth: boolean;
  provider: string;
  setName?: string;
}): React.JSX.Element {
  const showImage = useToggleSetting('emote-tooltips', true);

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
      <span className="zenx-chat-emote-wrap" data-zero-width={zeroWidth || undefined}>
        <img className="zenx-chat-emote" src={source} alt={name} decoding="async" />
      </span>
    </Tooltip>
  );
}

export function EmoteToken({
  id,
  name,
  imageUrl,
  zeroWidth = false,
  provider = 'Kick',
  setName,
}: EmoteTokenProps): React.JSX.Element {
  const display = useOptionalChatDisplay();
  const source = imageUrl ?? `https://files.kick.com/emotes/${id}/fullsize`;

  if (display?.delegatedTooltips) {
    return (
      <span
        className="zenx-chat-emote-wrap"
        data-zero-width={zeroWidth || undefined}
        data-zenx-tip={name}
        data-zenx-emote-src={source}
        data-zenx-emote-provider={provider}
        data-zenx-emote-set={setName}
      >
        <img className="zenx-chat-emote" src={source} alt={name} decoding="async" />
      </span>
    );
  }

  return <EmoteTooltipToken name={name} source={source} zeroWidth={zeroWidth} provider={provider} setName={setName} />;
}
