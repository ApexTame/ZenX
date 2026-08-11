import { ChevronDown, Lock, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getEmoteKey } from '~/common/emotes';
import type { ChatEmote, EmoteSet as EmoteSetValue } from '~/types/emotes';

interface EmoteSetProps {
  set: EmoteSetValue;
  collapsed: boolean;
  favorites: Set<string>;
  onSelect: (emote: ChatEmote) => void;
  onToggleFavorite: (emote: ChatEmote) => void;
  onToggle: () => void;
}

const emoteBatchSize = 96;

export function EmoteSet({
  set,
  collapsed,
  favorites,
  onSelect,
  onToggleFavorite,
  onToggle,
}: EmoteSetProps): React.JSX.Element {
  const [visibleCount, setVisibleCount] = useState(emoteBatchSize);
  const loadMore = useRef<HTMLDivElement>(null);
  const visibleEmotes = set.emotes.slice(0, visibleCount);
  const hasMore = visibleCount < set.emotes.length;
  const provider = set.emotes[0]?.provider ?? 'kick';

  useEffect(() => {
    const target = loadMore.current;
    if (!target || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((current) => Math.min(current + emoteBatchSize, set.emotes.length));
        }
      },
      { rootMargin: '200px 0px' },
    );
    observer.observe(target);
    return (): void => observer.disconnect();
  }, [hasMore, set.emotes.length]);

  return (
    <div className="zenx-emote-set">
      <button className="zenx-emote-set-header" aria-expanded={!collapsed} onClick={onToggle}>
        <ChevronDown className={collapsed ? 'collapsed' : ''} />
        <span className={`zenx-emote-set-avatar ${set.key === 'favorites' ? 'favorite' : provider}`}>
          {set.key === 'favorites' ? (
            <Star />
          ) : set.avatarUrl ? (
            <img src={set.avatarUrl} alt="" loading="lazy" />
          ) : provider === 'seventv' ? (
            '7'
          ) : (
            'K'
          )}
        </span>
        <span className="zenx-emote-set-name">{set.name}</span>
        <span className="zenx-emote-set-count">{set.emotes.length}</span>
      </button>
      {!collapsed && (
        <div className="zenx-emote-set-grid">
          {visibleEmotes.map((emote) => {
            const favorite = favorites.has(getEmoteKey(emote));
            return (
              <div key={`${emote.provider}-${emote.id}`} className="zenx-emote-container">
                <button
                  className={emote.locked ? 'zenx-emote locked' : 'zenx-emote'}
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
                  {emote.locked && <Lock className="zenx-emote-lock" />}
                  <span className="zenx-emote-image">
                    <img src={emote.imageUrl} alt="" loading="lazy" decoding="async" />
                  </span>
                  <span>{emote.name}</span>
                </button>
                {!emote.locked && (
                  <button
                    className={favorite ? 'zenx-emote-favorite active' : 'zenx-emote-favorite'}
                    aria-label={`${favorite ? 'Remove' : 'Add'} ${emote.name} ${favorite ? 'from' : 'to'} favorites`}
                    onClick={() => onToggleFavorite(emote)}
                  >
                    <Star />
                  </button>
                )}
              </div>
            );
          })}
          {hasMore && <div ref={loadMore} className="zenx-emote-load-more" aria-hidden="true" />}
        </div>
      )}
    </div>
  );
}
