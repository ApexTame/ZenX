import KickIcon from '~/assets/Icons/BrandIcons/KickIcon';
import GlobeIcon from '~/assets/Icons/ChatIcons/GlobeIcon';
import LockIcon from '~/assets/Icons/ChatIcons/LockIcon';
import StarIcon from '~/assets/Icons/ChatIcons/StarIcon';
import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';
import { memo, useState } from 'react';
import { getEmoteKey } from '~/common/emotes';
import { getEmoteIdentity } from '~/store/emotes/emoteStore';
import { GridColumns, GridPadding, RowStride } from '~/app/chat/emote-menu/emoteGrid';
import type { ChatEmote, EmoteSet as EmoteSetValue } from '~/types/emotes';

interface EmoteSetProps {
  set: EmoteSetValue;
  collapsed: boolean;
  totalRows: number;
  gridHeight: number;
  startRow: number;
  endRow: number;
  favorites: Set<string>;
  onSelect: (emote: ChatEmote) => void;
  onToggleFavorite: (emote: ChatEmote) => void;
  onToggle: (key: string) => void;
}

function SetAvatar({ set }: { set: EmoteSetValue }): React.JSX.Element {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const emote = set.emotes[0];
  const provider = emote?.provider ?? 'kick';

  if (set.key === 'favorites') return <StarIcon />;
  if (emote?.scope === 'global' && provider === 'kick') return <KickIcon viewBox="0 0 22.2326 26" />;
  if (emote?.scope === 'global') return <GlobeIcon />;
  if (set.avatarUrl && failedUrl !== set.avatarUrl) {
    return <img src={set.avatarUrl} alt="" loading="lazy" onError={() => setFailedUrl(set.avatarUrl ?? null)} />;
  }
  return <span>{set.name.slice(0, 1).toUpperCase()}</span>;
}

export const EmoteSet = memo(function EmoteSet({
  set,
  collapsed,
  totalRows,
  gridHeight,
  startRow,
  endRow,
  favorites,
  onSelect,
  onToggleFavorite,
  onToggle,
}: EmoteSetProps): React.JSX.Element {
  const provider = set.emotes[0]?.provider ?? 'kick';
  const hasVisibleRows = !collapsed && endRow > startRow;
  const visibleEmotes = hasVisibleRows ? set.emotes.slice(startRow * GridColumns, endRow * GridColumns) : [];
  const paddingTop = GridPadding + startRow * RowStride;
  const paddingBottom = GridPadding + (totalRows - endRow) * RowStride;

  return (
    <div className="zenx-emote-set">
      <button className="zenx-emote-set-header" aria-expanded={!collapsed} onClick={() => onToggle(set.key)}>
        <span className="zenx-emote-set-avatar" data-provider={set.key === 'favorites' ? 'favorite' : provider}>
          <SetAvatar set={set} />
        </span>
        <span className="zenx-emote-set-name">{set.name}</span>
        <span className="zenx-emote-set-count">{set.emotes.length}</span>
        <ChevronDownIcon className={collapsed ? 'collapsed' : ''} />
      </button>
      {!collapsed &&
        (hasVisibleRows ? (
          <div className="zenx-emote-grid" style={{ paddingTop, paddingBottom }}>
            {visibleEmotes.map((emote) => {
              const favorite = favorites.has(getEmoteKey(emote));
              return (
                <div key={getEmoteIdentity(emote)} className="zenx-emote-item">
                  <button
                    className="zenx-emote"
                    data-locked={emote.locked || undefined}
                    title={
                      emote.locked
                        ? `${emote.name} · Subscribe to use this emote`
                        : `${emote.name} · ${emote.provider === 'seventv' ? '7TV' : 'Kick'}`
                    }
                    aria-label={`${emote.locked ? 'Locked ' : 'Insert '}${emote.name}`}
                    disabled={emote.locked}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => onSelect(emote)}
                  >
                    {emote.locked && (
                      <LockIcon className="zenx-emote-lock" style={favorite ? { left: 2, right: 'auto' } : undefined} />
                    )}
                    <span className="zenx-emote-image">
                      <img src={emote.imageUrl} alt="" decoding="async" />
                    </span>
                    <span>{emote.name}</span>
                  </button>
                  {(!emote.locked || favorite) && (
                    <button
                      className="zenx-emote-favorite"
                      data-active={favorite || undefined}
                      aria-label={`${favorite ? 'Remove' : 'Add'} ${emote.name} ${favorite ? 'from' : 'to'} favorites`}
                      onClick={() => onToggleFavorite(emote)}
                    >
                      <StarIcon />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          gridHeight > 0 && <div style={{ height: gridHeight }} aria-hidden="true" />
        ))}
    </div>
  );
});
