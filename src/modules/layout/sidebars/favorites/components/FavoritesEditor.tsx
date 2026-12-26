import { useEffect, useRef, useState } from 'react';
import { asRecord } from '~/common/objects';
import { getChannel, normalizeChannelSlug } from '~/lib/Kick/getChannel';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import { EditorPanel } from '~/UI/EditorPanel';
import { FavoriteFollowedList } from '~/modules/layout/sidebars/favorites/components/FavoriteFollowedList';
import { FavoriteGroupSection } from '~/modules/layout/sidebars/favorites/components/FavoriteGroupSection';
import {
  finishSidebarFavoriteEdits,
  saveSidebarFavoriteGroup,
  updateSidebarFavorites,
  useSidebarFavorites,
} from '~/modules/layout/sidebars/favorites/favoritesStore';

interface AddChannelFormProps {
  loading: boolean;
  setLoading: (loading: boolean) => void;
}

function AddChannelForm({ loading, setLoading }: AddChannelFormProps): React.JSX.Element {
  const [value, setValue] = useState('');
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
      const saveError = await updateSidebarFavorites((settings) => ({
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
      if (controller.signal.aborted) return;
      if (saveError) setError(saveError);
      else setValue('');
    } catch {
      if (!controller.signal.aborted) setError('Could not find this channel. Check its name and try again.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  return (
    <div>
      <div className="zenx-favorites-add">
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
            if (event.key === 'Enter') add();
          }}
        />
        <button type="button" className="zenx-editor-button" disabled={!value.trim() || loading} onClick={() => add()}>
          {loading ? 'Adding…' : 'Add channel'}
        </button>
      </div>
      {error ? (
        <span className="zenx-favorites-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function FavoritesEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const settings = useSidebarFavorites();
  const [addingChannel, setAddingChannel] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupError, setGroupError] = useState('');
  const [addingGroup, setAddingGroup] = useState(false);

  const addGroup = async (): Promise<void> => {
    const label = groupName.trim();
    if (!label || addingGroup) return;
    setAddingGroup(true);
    const error = await saveSidebarFavoriteGroup(label);
    setAddingGroup(false);
    setGroupError(error);
    if (!error) setGroupName('');
  };

  return (
    <EditorPanel
      className="zenx-favorites-editor"
      title="Your sidebar"
      description="Pin your followed channels or add a channel by name. Choose groups and order below. Changes save automatically."
      doneDisabled={addingChannel || addingGroup}
      onDone={async () => {
        if (await finishSidebarFavoriteEdits()) onClose();
      }}
    >
      <AddChannelForm loading={addingChannel} setLoading={setAddingChannel} />
      <div className="zenx-favorites-add">
        <input
          aria-label="New sidebar group"
          placeholder="Group name"
          maxLength={40}
          value={groupName}
          disabled={addingGroup}
          onChange={(event) => {
            setGroupName(event.currentTarget.value);
            setGroupError('');
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') addGroup();
          }}
        />
        <button
          type="button"
          className="zenx-editor-button"
          disabled={!groupName.trim() || addingGroup}
          onClick={addGroup}
        >
          Add group
        </button>
      </div>
      {groupError ? (
        <span className="zenx-favorites-error" role="alert">
          {groupError}
        </span>
      ) : null}
      <FavoriteGroupSection group={{ id: '', name: 'Favorites', collapsed: false }} settings={settings} />
      {settings.groups.map((group) => (
        <FavoriteGroupSection key={`${group.id}:${group.name}`} group={group} settings={settings} />
      ))}
      <FavoriteFollowedList settings={settings} />
    </EditorPanel>
  );
}
