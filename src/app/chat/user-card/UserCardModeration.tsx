import BanIcon from '~/assets/Icons/ActionIcons/BanIcon';
import GlobeIcon from '~/assets/Icons/ChatIcons/GlobeIcon';
import ResetIcon from '~/assets/Icons/ActionIcons/ResetIcon';
import LoadingIcon from '~/assets/Icons/ControlIcons/LoadingIcon';
import type { KickChatSender } from '~/types/chat';
import { Tooltip } from '~/UI/Tooltip';

import { useUserCardModeration } from '~/app/chat/user-card/useUserCardModeration';
interface UserCardModerationProps {
  channelSlug: string;
  sender: KickChatSender;
  initiallyBanned: boolean;
}

const timeoutOptions: Array<{ label: string; minutes: number }> = [
  { label: '1m', minutes: 1 },
  { label: '5m', minutes: 5 },
  { label: '10m', minutes: 10 },
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '4h', minutes: 240 },
  { label: '12h', minutes: 720 },
  { label: '1d', minutes: 1440 },
  { label: '7d', minutes: 10080 },
];

export function UserCardModeration({
  channelSlug,
  sender,
  initiallyBanned,
}: UserCardModerationProps): React.JSX.Element {
  const { banned, busy, busyAction, error, moderate } = useUserCardModeration(channelSlug, sender, initiallyBanned);
  return (
    <div className="zenx-user-card-mod">
      <div>
        <div className="zenx-user-card-mod-actions">
          <Tooltip content="Ban" variant="chat" placement="bottom">
            <button
              className="zenx-user-card-mod-button"
              data-action="ban"
              aria-label={`Ban ${sender.username}`}
              disabled={busy || banned}
              onClick={() => void moderate('ban')}
            >
              {busyAction === 'ban' ? <LoadingIcon className="spin" /> : <BanIcon />}
            </button>
          </Tooltip>
          <Tooltip content={`Cross Ban ${sender.username}`} variant="chat" placement="bottom">
            <button
              className="zenx-user-card-mod-button"
              data-action="cross-ban"
              aria-label={`Ban ${sender.username} in all moderated channels`}
              disabled={busy || banned}
              onClick={() => void moderate('cross-ban')}
            >
              {busyAction === 'cross-ban' ? <LoadingIcon className="spin" /> : <GlobeIcon />}
            </button>
          </Tooltip>
        </div>
        <div className="zenx-user-card-mod-timeouts" aria-label="Timeout duration">
          {timeoutOptions.map(({ label, minutes }) => (
            <Tooltip key={minutes} content={`Timeout for ${label}`} variant="chat" placement="bottom">
              <button disabled={busy || banned} onClick={() => void moderate(minutes)}>
                {busyAction === minutes ? <LoadingIcon className="spin" /> : label}
              </button>
            </Tooltip>
          ))}
        </div>
        <Tooltip content="Unban" variant="chat" placement="bottom">
          <button
            className="zenx-user-card-mod-button"
            data-action="unban"
            aria-label={`Unban ${sender.username}`}
            disabled={busy || !banned}
            onClick={() => void moderate('unban')}
          >
            {busyAction === 'unban' ? <LoadingIcon className="spin" /> : <ResetIcon />}
          </button>
        </Tooltip>
      </div>
      {error && <span className="zenx-user-card-mod-error">{error}</span>}
    </div>
  );
}
