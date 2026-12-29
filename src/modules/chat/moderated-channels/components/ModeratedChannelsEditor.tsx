import AddIcon from '~/assets/Icons/ControlIcons/AddIcon';
import DeleteIcon from '~/assets/Icons/ActionIcons/DeleteIcon';
import { useEffect, useId, useRef, useState } from 'react';
import { normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { deleteModeratedChannel, saveModeratedChannel, subscribeModeratedChannels } from '~/db/moderation';
import { getModerationAccess } from '~/lib/Kick/moderation';
import { ChannelPicker } from '~/UI/channel-picker/ChannelPicker';

export function ModeratedChannelsEditor(): React.JSX.Element {
  const [channels, setChannels] = useState<string[] | null>();
  const [channelInput, setChannelInput] = useState('');
  const [message, setMessage] = useState('');
  const [failedRemoval, setFailedRemoval] = useState('');
  const [checking, setChecking] = useState(false);
  const accessRequest = useRef<AbortController | null>(null);
  const searchId = useId();
  const channelSlug = normalizeChannelSlug(channelInput);
  const invalid = Boolean(channelInput.trim()) && !channelSlug;
  const duplicate = channels?.includes(channelSlug) ?? false;
  const canAdd = Boolean(channels && channelSlug) && !duplicate && !checking;

  useEffect(() => {
    const unsubscribe = subscribeModeratedChannels(setChannels);
    return (): void => {
      accessRequest.current?.abort();
      accessRequest.current = null;
      unsubscribe();
    };
  }, []);

  const changeChannel = (value: string): void => {
    setChannelInput(value);
    setMessage('');
  };

  const addChannel = async (): Promise<void> => {
    if (!canAdd || accessRequest.current) return;

    const controller = new AbortController();
    accessRequest.current = controller;
    setChecking(true);
    setMessage('');
    try {
      const access = await getModerationAccess(channelSlug, controller.signal);
      if (controller.signal.aborted) return;
      if (!access.canModerate) {
        setMessage(`Kick didn’t confirm moderator access for ${channelSlug}.`);
        return;
      }

      await saveModeratedChannel(channelSlug);
      if (controller.signal.aborted) return;
      setChannelInput('');
      setMessage(`${channelSlug} was added.`);
    } catch {
      if (!controller.signal.aborted) setMessage(`Could not save ${channelSlug}. Try again.`);
    } finally {
      if (accessRequest.current === controller) {
        accessRequest.current = null;
        setChecking(false);
      }
    }
  };

  return (
    <div className="zenx-editor">
      <form
        className="zenx-editor-form zenx-editor-panel"
        onSubmit={(event) => {
          event.preventDefault();
          addChannel();
        }}
      >
        <div className="zenx-moderated-add">
          <div className="zenx-moderated-field">
            <label htmlFor={searchId}>Channel name or Kick URL</label>
            <ChannelPicker
              id={searchId}
              label="Channel name or Kick URL"
              value={channelInput}
              query={channelSlug}
              excluded={channels ?? []}
              placeholder="channel name"
              disabled={checking}
              invalid={invalid}
              onChange={changeChannel}
              onSelect={(channel) => changeChannel(channel.slug)}
            />
          </div>
          <button type="submit" className="zenx-editor-button" disabled={!canAdd}>
            <AddIcon aria-hidden="true" /> {checking ? 'Checking…' : 'Add channel'}
          </button>
        </div>
        {(checking || invalid || duplicate || message) && (
          <span className="zenx-editor-empty" role="status">
            {checking
              ? 'Checking moderator access…'
              : invalid
                ? 'Enter a channel name or Kick URL.'
                : duplicate
                  ? 'This channel is already saved.'
                  : message}
          </span>
        )}
      </form>
      <h3 className="zenx-moderated-title">Saved channels</h3>
      {failedRemoval && channels?.includes(failedRemoval) && (
        <span className="zenx-editor-empty" role="alert">
          Could not remove {failedRemoval}. Try again.
        </span>
      )}
      {channels === undefined ? (
        <span className="zenx-editor-empty">Loading channels…</span>
      ) : channels === null ? (
        <span className="zenx-editor-empty" role="alert">
          Could not load saved channels. Reopen settings to try again.
        </span>
      ) : channels.length ? (
        <div className="zenx-editor-list">
          {channels.map((channel) => (
            <div className="zenx-editor-row zenx-moderated-channel" key={channel}>
              <a
                className="zenx-editor-row-title"
                href={`https://kick.com/${encodeURIComponent(channel)}`}
                target="_blank"
                rel="noreferrer"
              >
                {channel}
              </a>
              <button
                type="button"
                className="zenx-editor-button"
                aria-label={`Remove ${channel}`}
                onClick={() => {
                  setMessage('');
                  setFailedRemoval('');
                  deleteModeratedChannel(channel).catch(() => setFailedRemoval(channel));
                }}
              >
                <DeleteIcon aria-hidden="true" /> Remove
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="zenx-editor-empty">No moderated channels saved.</p>
      )}
    </div>
  );
}
