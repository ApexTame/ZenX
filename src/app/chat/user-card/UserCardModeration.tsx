import BanIcon from '~/assets/Icons/ActionIcons/BanIcon';
import GlobeIcon from '~/assets/Icons/ChatIcons/GlobeIcon';
import ResetIcon from '~/assets/Icons/ActionIcons/ResetIcon';
import LoadingIcon from '~/assets/Icons/ControlIcons/LoadingIcon';
import { useState } from 'react';
import { banUser, banUserInAllModeratedChannels, timeoutUser, unbanUser } from '~/lib/Kick/moderation';
import { clearModeratedUser, getModeratedChannels, hideModeratedUser } from '~/db/moderation';
import type { KickChatSender } from '~/types/chat';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface UserCardModerationProps {
  channelSlug: string;
  sender: KickChatSender;
  initiallyBanned: boolean;
}

type ModerationAction = 'ban' | 'cross-ban' | 'unban' | number;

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
  const [banOverride, setBanOverride] = useState<boolean | null>(null);
  const [previouslyBanned, setPreviouslyBanned] = useState(initiallyBanned);
  const [busyAction, setBusyAction] = useState<ModerationAction | null>(null);
  const [error, setError] = useState('');
  const banned = banOverride ?? initiallyBanned;
  const busy = busyAction !== null;

  if (previouslyBanned !== initiallyBanned) {
    setPreviouslyBanned(initiallyBanned);
    setBanOverride(null);
  }

  const moderate = async (action: ModerationAction): Promise<void> => {
    setBusyAction(action);
    setError('');
    try {
      if (action === 'ban') {
        await banUser(channelSlug, sender.id, sender.username);
        await hideModeratedUser(channelSlug, sender.username);
        setBanOverride(true);
      } else if (action === 'cross-ban') {
        const channels = await getModeratedChannels();
        const results = await banUserInAllModeratedChannels(channels, channelSlug, sender.id, sender.username);
        const failures = results.filter((result) => !result.success).length;
        if (failures > 0) setError(`Could not ban ${sender.username} in ${failures} moderated channels.`);
        if (results.some((result) => result.channelSlug === channelSlug && result.success)) {
          await hideModeratedUser(channelSlug, sender.username);
          setBanOverride(true);
        }
      } else if (action === 'unban') {
        await unbanUser(channelSlug, sender.id, sender.username);
        await clearModeratedUser(channelSlug, sender.username);
        setBanOverride(false);
      } else {
        await timeoutUser(channelSlug, sender.id, sender.username, action);
        await hideModeratedUser(channelSlug, sender.username);
        setBanOverride(true);
      }
    } catch {
      setError(`Could not ${typeof action === 'number' ? 'timeout' : action.replace('-', ' ')} ${sender.username}.`);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="zenx-user-card-moderation">
      <div>
        <div className="zenx-user-card-ban-actions">
          <Tooltip content="Ban" variant="chat" placement="bottom">
            <button
              className="zenx-user-card-mod-button ban"
              aria-label={`Ban ${sender.username}`}
              disabled={busy || banned}
              onClick={() => void moderate('ban')}
            >
              {busyAction === 'ban' ? <LoadingIcon className="spin" /> : <BanIcon />}
            </button>
          </Tooltip>
          <Tooltip content={`Cross Ban ${sender.username}`} variant="chat" placement="bottom">
            <button
              className="zenx-user-card-mod-button cross-ban"
              aria-label={`Ban ${sender.username} in all moderated channels`}
              disabled={busy || banned}
              onClick={() => void moderate('cross-ban')}
            >
              {busyAction === 'cross-ban' ? <LoadingIcon className="spin" /> : <GlobeIcon />}
            </button>
          </Tooltip>
        </div>
        <div className="zenx-user-card-timeouts" aria-label="Timeout duration">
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
            className="zenx-user-card-mod-button unban"
            aria-label={`Unban ${sender.username}`}
            disabled={busy || !banned}
            onClick={() => void moderate('unban')}
          >
            {busyAction === 'unban' ? <LoadingIcon className="spin" /> : <ResetIcon />}
          </button>
        </Tooltip>
      </div>
      {error && <span className="zenx-user-card-error">{error}</span>}
    </div>
  );
}
