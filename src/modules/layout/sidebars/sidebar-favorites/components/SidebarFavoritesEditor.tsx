import { EditorHeading } from '~/UI/EditorHeading';
import { EditorActions } from '~/UI/EditorActions';
import { useState } from 'react';
import type { ModuleEditorProps } from '~/modules/moduleDefinition';
import { useSidebarFavorites } from '~/modules/layout/sidebars/sidebar-favorites/useSidebarFavorites';
import { updateSidebarFavorites } from '~/modules/layout/sidebars/sidebar-favorites/sidebarFavorites';
import { FavoriteGroupEditor } from '~/modules/layout/sidebars/sidebar-favorites/components/FavoriteGroupEditor';
import { FavoriteChannelInput } from '~/modules/layout/sidebars/sidebar-favorites/components/FavoriteChannelInput';
import { FavoriteFollowedChannels } from '~/modules/layout/sidebars/sidebar-favorites/components/FavoriteFollowedChannels';

export function SidebarFavoritesEditor({ onClose }: ModuleEditorProps): React.JSX.Element {
  const settings = useSidebarFavorites();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const add = (): void => {
    const label = name.trim();
    if (!label) return;
    if (settings.groups.some((group) => group.name.toLowerCase() === label.toLowerCase())) {
      setError('This group already exists.');
      return;
    }
    updateSidebarFavorites((current) => ({
      ...current,
      groups: [...current.groups, { id: crypto.randomUUID(), name: label, collapsed: false }],
    }));
    setName('');
    setError('');
  };
  return (
    <div className="zenx-sidebar-favorites-editor zenx-editor-panel">
      <EditorHeading
        title="Your sidebar"
        description="Pin your followed channels or add a channel by name. Choose groups and order below. Changes save automatically."
      />
      <FavoriteChannelInput />
      <div className="zenx-favorite-editor-add">
        <input
          aria-label="New sidebar group"
          placeholder="Group name"
          maxLength={40}
          value={name}
          onChange={(event) => {
            setName(event.currentTarget.value);
            setError('');
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') add();
          }}
        />
        <button className="zenx-settings-editor-button" disabled={!name.trim()} onClick={add}>
          Add group
        </button>
      </div>
      {error ? <span className="zenx-favorite-editor-error">{error}</span> : null}
      <FavoriteGroupEditor group={{ id: '', name: 'Favorites', collapsed: false }} settings={settings} />
      {settings.groups.map((group) => (
        <FavoriteGroupEditor key={`${group.id}:${group.name}`} group={group} settings={settings} />
      ))}
      <FavoriteFollowedChannels settings={settings} />
      <EditorActions>
        <button className="zenx-settings-editor-button" onClick={onClose}>
          Done
        </button>
      </EditorActions>
    </div>
  );
}
