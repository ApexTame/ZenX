import { Ban, Clock, LoaderCircle, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { banUser, timeoutUser, unbanUser } from '~/lib/moderation';
import { hideModeratedUser } from '~/db/database';
import type { KickChatSender } from '~/types/chat';
import SelectBox from '~/app/settings/components/Inputs/SelectBox';
import { Tooltip } from '~/app/settings/components/Tooltip';

interface UserCardModerationProps {
  channelSlug: string;
  sender: KickChatSender;
  initiallyBanned: boolean;
}

type ModerationAction = 'ban' | 'timeout' | 'unban';
type TimeoutValue = '1' | '10' | '30' | '60' | '240' | '1440' | '10080';

const timeoutOptions: Array<{ label: string; value: TimeoutValue }> = [
  { label: '1 minute', value: '1' },
  { label: '10 minutes', value: '10' },
  { label: '30 minutes', value: '30' },
  { label: '1 hour', value: '60' },
  { label: '4 hours', value: '240' },
  { label: '1 day', value: '1440' },
  { label: '7 days', value: '10080' },
];

export function UserCardModeration({
  channelSlug,
  sender,
  initiallyBanned,
}: UserCardModerationProps): React.JSX.Element {
  const [timeoutMinutes, setTimeoutMinutes] = useState<TimeoutValue>('10');
  const [banOverride, setBanOverride] = useState<boolean | null>(null);
  const [busyAction, setBusyAction] = useState<ModerationAction | null>(null);
  const [error, setError] = useState('');
  const banned = banOverride ?? initiallyBanned;
  const busy = busyAction !== null;
  const timeoutLabel = timeoutOptions.find((option) => option.value === timeoutMinutes)?.label ?? '10 minutes';

  const moderate = async (action: ModerationAction): Promise<void> => {
    setBusyAction(action);
    setError('');
    try {
      if (action === 'ban') {
        await banUser(channelSlug, sender.id, sender.username);
        await hideModeratedUser(channelSlug, sender.username);
        setBanOverride(true);
      } else if (action === 'unban') {
        await unbanUser(channelSlug, sender.id, sender.username);
        setBanOverride(false);
      } else {
        await timeoutUser(channelSlug, sender.id, sender.username, Number(timeoutMinutes));
        await hideModeratedUser(channelSlug, sender.username);
        setBanOverride(true);
      }
    } catch {
      setError(`Could not ${action} ${sender.username}.`);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="zenx-user-card-moderation">
      <div>
        <Tooltip content={`${banned ? 'Unban' : 'Ban'} ${sender.username}`} variant="chat" placement="bottom">
          <button
            className={`zenx-user-card-mod-button ${banned ? 'unban' : 'ban'}`}
            aria-label={`${banned ? 'Unban' : 'Ban'} ${sender.username}`}
            disabled={busy}
            onClick={() => void moderate(banned ? 'unban' : 'ban')}
          >
            {busyAction === 'ban' || busyAction === 'unban' ? (
              <LoaderCircle className="spin" />
            ) : banned ? (
              <RotateCcw />
            ) : (
              <Ban />
            )}
          </button>
        </Tooltip>
        <SelectBox
          ariaLabel="Timeout duration"
          value={timeoutMinutes}
          options={timeoutOptions}
          disabled={busy || banned}
          onChange={setTimeoutMinutes}
        />
        <Tooltip content={`Timeout ${sender.username} for ${timeoutLabel}`} variant="chat" placement="bottom">
          <button
            className="zenx-user-card-mod-button timeout"
            aria-label={`Timeout ${sender.username} for ${timeoutLabel}`}
            disabled={busy || banned}
            onClick={() => void moderate('timeout')}
          >
            {busyAction === 'timeout' ? <LoaderCircle className="spin" /> : <Clock />}
          </button>
        </Tooltip>
      </div>
      {error && <span className="zenx-user-card-error">{error}</span>}
    </div>
  );
}
