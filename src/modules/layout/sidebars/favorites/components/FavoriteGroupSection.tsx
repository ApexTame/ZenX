import { useState } from 'react';
import type { ReactNode } from 'react';
import PinOffIcon from '~/assets/Icons/ActionIcons/PinOffIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import FolderIcon from '~/assets/Icons/ModuleIcons/FolderIcon';
import SelectBox from '~/app/settings/components/inputs/SelectBox';
import type { SidebarFavoriteGroup, SidebarFavoritesSettings } from '~/modules/layout/sidebars/core/sidebarTypes';
import {
  moveSidebarFavorite,
  moveSidebarFavoriteGroup,
  updateSidebarFavorites,
} from '~/modules/layout/sidebars/favorites/favoritesStore';

interface FavoriteChannelIdentityProps {
  username: string;
  profilePicture: string;
  children?: ReactNode;
}

export function FavoriteChannelIdentity({
  username,
  profilePicture,
  children,
}: FavoriteChannelIdentityProps): React.JSX.Element {
  return (
    <div className="zenx-favorite-channel-identity">
      <span className="zenx-favorite-channel-avatar">
        {profilePicture ? <img src={profilePicture} alt="" loading="lazy" /> : username.slice(0, 1).toUpperCase()}
      </span>
      <div className="zenx-favorite-channel-details">
        <span>{username}</span>
        {children}
      </div>
    </div>
  );
}

interface OrderButtonsProps {
  label: string;
  first: boolean;
  last: boolean;
  onMove: (direction: -1 | 1) => void;
}

function OrderButtons({ label, first, last, onMove }: OrderButtonsProps): React.JSX.Element {
  return (
    <div className="zenx-favorite-order-buttons">
      <button type="button" aria-label={`Move ${label} up`} disabled={first} onClick={() => onMove(-1)}>
        <ChevronDownIcon className="up" />
      </button>
      <button type="button" aria-label={`Move ${label} down`} disabled={last} onClick={() => onMove(1)}>
        <ChevronDownIcon />
      </button>
    </div>
  );
}

interface FavoriteGroupSectionProps {
  group: SidebarFavoriteGroup;
  settings: SidebarFavoritesSettings;
}

export function FavoriteGroupSection({ group, settings }: FavoriteGroupSectionProps): React.JSX.Element {
  const [name, setName] = useState(group.name);
  const members = settings.channels.filter((favorite) => favorite.groupId === group.id);
  const index = settings.groups.findIndex((item) => item.id === group.id);
  const groupOptions = [
    { label: 'Favorites', value: '' },
    ...settings.groups.map((item) => ({ label: item.name, value: item.id })),
  ];

  const rename = (): void => {
    const nextName = name.trim();
    if (!nextName) {
      setName(group.name);
      return;
    }
    updateSidebarFavorites((current) => ({
      ...current,
      groups: current.groups.map((item) => (item.id === group.id ? { ...item, name: nextName } : item)),
    }));
  };

  const remove = (): void => {
    updateSidebarFavorites((current) => ({
      channels: current.channels.map((favorite) =>
        favorite.groupId === group.id ? { ...favorite, groupId: '' } : favorite,
      ),
      groups: current.groups.filter((item) => item.id !== group.id),
    }));
  };

  return (
    <div className="zenx-favorite-editor-group">
      <div className="zenx-favorite-editor-group-heading">
        {group.id ? (
          <>
            <FolderIcon aria-hidden="true" />
            <input
              aria-label={`Rename ${group.name} group`}
              value={name}
              maxLength={40}
              onChange={(event) => setName(event.currentTarget.value)}
              onBlur={rename}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  setName(group.name);
                }
              }}
            />
            <OrderButtons
              label={`${group.name} group`}
              first={index === 0}
              last={index === settings.groups.length - 1}
              onMove={(direction) =>
                updateSidebarFavorites((current) => moveSidebarFavoriteGroup(current, group.id, direction))
              }
            />
            <button
              type="button"
              aria-label={`Remove ${group.name} group`}
              title="Remove group; keep its favorites"
              onClick={remove}
            >
              <CloseIcon />
            </button>
          </>
        ) : (
          <span>Favorites</span>
        )}
      </div>

      {!members.length ? (
        <span className="zenx-favorite-editor-empty">No pinned channels in this group.</span>
      ) : (
        members.map((favorite, position) => (
          <div className="zenx-favorite-editor-channel" key={favorite.slug}>
            <FavoriteChannelIdentity username={favorite.username} profilePicture={favorite.profilePicture} />
            <SelectBox
              ariaLabel={`Group for ${favorite.username}`}
              value={favorite.groupId}
              options={groupOptions}
              onChange={(groupId) =>
                updateSidebarFavorites((current) => ({
                  ...current,
                  channels: current.channels.map((item) => (item.slug === favorite.slug ? { ...item, groupId } : item)),
                }))
              }
            />
            <OrderButtons
              label={favorite.username}
              first={position === 0}
              last={position === members.length - 1}
              onMove={(direction) =>
                updateSidebarFavorites((current) => moveSidebarFavorite(current, favorite.slug, direction))
              }
            />
            <button
              type="button"
              aria-label={`Unpin ${favorite.username}`}
              onClick={() =>
                updateSidebarFavorites((current) => ({
                  ...current,
                  channels: current.channels.filter((item) => item.slug !== favorite.slug),
                }))
              }
            >
              <PinOffIcon />
            </button>
          </div>
        ))
      )}
    </div>
  );
}
