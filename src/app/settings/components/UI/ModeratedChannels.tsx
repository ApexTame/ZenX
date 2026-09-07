import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import { useEffect, useState } from 'react';
import { normalizeChannelSlug } from '~/lib/Kick/getChannel';
import {
  deleteModeratedChannel,
  getModeratedChannels,
  saveModeratedChannel,
  subscribeModeratedChannels,
} from '~/db/moderation';
import { getModerationAccess } from '~/lib/Kick/moderation';

export function ModeratedChannels(): React.JSX.Element {
  const [channels, setChannels] = useState<string[]>([]);
  const [channelInput, setChannelInput] = useState('');
  const [message, setMessage] = useState('');
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let active = true;
    const load = (): void => {
      void getModeratedChannels().then((items) => {
        if (active) setChannels(items);
      });
    };
    load();
    const unsubscribe = subscribeModeratedChannels(load);
    return (): void => {
      active = false;
      unsubscribe();
    };
  }, []);

  const addChannel = (): void => {
    const channelSlug = normalizeChannelSlug(channelInput);
    if (!channelSlug || checking) {
      setMessage('Enter a valid Kick channel name.');
      return;
    }
    if (channels.includes(channelSlug)) {
      setMessage('That channel is already saved.');
      return;
    }

    const controller = new AbortController();
    setChecking(true);
    setMessage('Checking moderator access…');
    void getModerationAccess(channelSlug, controller.signal)
      .then(async (access) => {
        if (!access.canModerate) throw new Error('No moderator access');
        await saveModeratedChannel(channelSlug);
        setChannelInput('');
        setMessage(`${channelSlug} was added.`);
      })
      .catch(() => setMessage(`You don't have moderator access for ${channelSlug}.`))
      .finally(() => setChecking(false));
  };

  return (
    <div className="zenx-settings-moderated-channels">
      <div className="zenx-settings-moderated-heading">
        <span className="zenx-settings-moderated-title">Moderated channels</span>
        <span>Add Channels or channel links you are a moderator in.</span>
      </div>
      <div className="zenx-settings-moderated-add">
        <input
          value={channelInput}
          placeholder="Channel name or Kick URL"
          aria-label="Channel name"
          onChange={(event) => setChannelInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') addChannel();
          }}
        />
        <button disabled={checking} onClick={addChannel}>
          <AddIcon aria-hidden="true" /> Add
        </button>
      </div>
      {channels.length > 0 && (
        <div className="zenx-settings-moderated-list">
          {channels.map((channel) => (
            <div key={channel}>
              <span>{channel}</span>
              <button aria-label={`Remove ${channel}`} onClick={() => void deleteModeratedChannel(channel)}>
                <CloseIcon />
              </button>
            </div>
          ))}
        </div>
      )}
      {message && <span className="zenx-settings-profile-message">{message}</span>}
    </div>
  );
}
