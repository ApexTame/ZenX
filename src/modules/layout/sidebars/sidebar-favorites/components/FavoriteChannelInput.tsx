import { useEffect, useRef, useState } from 'react';
import { asRecord } from '~/common/objects';
import { getChannel, normalizeChannelSlug } from '~/lib/Kick/getChannel';
import { updateSidebarFavorites } from '~/modules/layout/sidebars/sidebar-favorites/sidebarFavorites';

export function FavoriteChannelInput(): React.JSX.Element {
  const [value, setValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  const add = async (): Promise<void> => {
    const slug = normalizeChannelSlug(value);
    if (loading) return;
    if (!slug) {
      setError('Enter a channel name or Kick link.');
      return;
    }
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const channel = await getChannel(slug, controller.signal);
      if (controller.signal.aborted) return;
      const channelSlug = normalizeChannelSlug(channel.slug) || slug;
      const user = asRecord(asRecord(channel)?.user);
      updateSidebarFavorites((settings) => ({
        ...settings,
        channels: settings.channels.some((favorite) => favorite.slug === channelSlug)
          ? settings.channels
          : [
              ...settings.channels,
              {
                slug: channelSlug,
                username: typeof user?.username === 'string' ? user.username : channel.slug,
                profilePicture: typeof user?.profile_pic === 'string' ? user.profile_pic : '',
                groupId: '',
              },
            ],
      }));
      setValue('');
    } catch {
      if (!controller.signal.aborted) setError('Could not find this channel. Check its name and try again.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  return (
    <div className="zenx-favorite-editor-input">
      <div className="zenx-favorite-editor-add">
        <input
          aria-label="Add a favorite channel"
          placeholder="Channel name or Kick link"
          value={value}
          disabled={loading}
          onChange={(event) => {
            setValue(event.currentTarget.value);
            setError('');
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void add();
          }}
        />
        <button className="zenx-settings-editor-button" disabled={!value.trim() || loading} onClick={() => void add()}>
          {loading ? 'Adding…' : 'Add channel'}
        </button>
      </div>
      {error ? <span className="zenx-favorite-editor-error">{error}</span> : null}
    </div>
  );
}
