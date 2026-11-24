import { useEffect, useRef, useState } from 'react';
import { asRecord } from '~/common/objects';
import { getChannel, normalizeChannelSlug } from '~/lib/Kick/getChannel';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import { EditorPanel } from '~/UI/EditorPanel';
import { FavoriteFollowedList } from '~/modules/layout/sidebars/favorites/components/FavoriteFollowedList';
import { FavoriteGroupSection } from '~/modules/layout/sidebars/favorites/components/FavoriteGroupSection';
import { updateSidebarFavorites, useSidebarFavorites } from '~/modules/layout/sidebars/favorites/favoritesStore';

function AddChannelForm(): React.JSX.Element {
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
    <div>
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
        <button
          type="button"
          className="zenx-settings-editor-button"
          disabled={!value.trim() || loading}
          onClick={() => void add()}
        >
          {loading ? 'Adding…' : 'Add channel'}
        </button>
      </div>
      {error ? <span className="zenx-favorite-editor-error">{error}</span> : null}
    </div>
  );
}

export function FavoritesEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const settings = useSidebarFavorites();
  const [groupName, setGroupName] = useState('');
  const [groupError, setGroupError] = useState('');

  const addGroup = (): void => {
    const label = groupName.trim();
    if (!label) return;
    if (settings.groups.some((group) => group.name.toLowerCase() === label.toLowerCase())) {
      setGroupError('This group already exists.');
      return;
    }
    updateSidebarFavorites((current) => ({
      ...current,
      groups: [...current.groups, { id: crypto.randomUUID(), name: label, collapsed: false }],
    }));
    setGroupName('');
    setGroupError('');
  };

  return (
    <EditorPanel
      className="zenx-sidebar-favorites-editor"
      title="Your sidebar"
      description="Pin your followed channels or add a channel by name. Choose groups and order below. Changes save automatically."
      onDone={onClose}
    >
      <AddChannelForm />
      <div className="zenx-favorite-editor-add">
        <input
          aria-label="New sidebar group"
          placeholder="Group name"
          maxLength={40}
          value={groupName}
          onChange={(event) => {
            setGroupName(event.currentTarget.value);
            setGroupError('');
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') addGroup();
          }}
        />
        <button type="button" className="zenx-settings-editor-button" disabled={!groupName.trim()} onClick={addGroup}>
          Add group
        </button>
      </div>
      {groupError ? <span className="zenx-favorite-editor-error">{groupError}</span> : null}
      <FavoriteGroupSection group={{ id: '', name: 'Favorites', collapsed: false }} settings={settings} />
      {settings.groups.map((group) => (
        <FavoriteGroupSection key={`${group.id}:${group.name}`} group={group} settings={settings} />
      ))}
      <FavoriteFollowedList settings={settings} />
    </EditorPanel>
  );
}
