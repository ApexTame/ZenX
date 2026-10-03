import type { ChatEmote } from '~/types/emotes';
import { useEmoteMenu } from '~/app/chat/emote-menu/useEmoteMenu';
import { EmoteMenuHeader } from '~/app/chat/emote-menu/EmoteMenuHeader';
import { EmoteMenuTabs } from '~/app/chat/emote-menu/EmoteMenuTabs';
import { EmoteSet } from '~/app/chat/emote-menu/EmoteSet';

interface EmoteMenuProps {
  emotes: ChatEmote[];
  loading: boolean;
  onClose: () => void;
  onSelect: (emote: ChatEmote) => void;
}

export function EmoteMenu({ emotes, loading, onClose, onSelect }: EmoteMenuProps): React.JSX.Element {
  const { filter, query, collapsedSets, favorites, searchInput, sets, setFilter, setQuery, toggleSet, toggleFavorite } =
    useEmoteMenu(emotes);

  return (
    <div className="zenx-emote-menu" aria-label="ZenX emote menu">
      <EmoteMenuHeader query={query} searchInput={searchInput} onQueryChange={setQuery} onClose={onClose} />
      <EmoteMenuTabs selected={filter} onSelect={setFilter} />
      <div className="zenx-emote-menu-body">
        {loading && <div className="zenx-emote-menu-empty">Loading emotes…</div>}
        {!loading && !sets.length && <div className="zenx-emote-menu-empty">No emotes found.</div>}
        {!loading &&
          sets.map((set) => (
            <EmoteSet
              key={set.key}
              set={set}
              collapsed={collapsedSets.has(set.key)}
              favorites={favorites}
              onSelect={onSelect}
              onToggleFavorite={toggleFavorite}
              onToggle={() => toggleSet(set.key)}
            />
          ))}
      </div>
    </div>
  );
}
