import { Search } from 'lucide-react';
import type { RefObject } from 'react';
import XIcon from '~/assets/Icons/global/XIcon';
import ZenXIcon from '~/assets/Icons/global/ZenXIcon';

interface EmoteMenuHeaderProps {
  query: string;
  searchInput: RefObject<HTMLInputElement | null>;
  onQueryChange: (query: string) => void;
  onClose: () => void;
}

export function EmoteMenuHeader({
  query,
  searchInput,
  onQueryChange,
  onClose,
}: EmoteMenuHeaderProps): React.JSX.Element {
  return (
    <>
      <div className="zenx-emote-menu-header">
        <span className="zenx-emote-menu-logo" title="ZenX emotes">
          <ZenXIcon />
        </span>
        <button className="zenx-emote-menu-close" aria-label="emote menu" onClick={onClose}>
          <XIcon />
        </button>
      </div>
      <label className="zenx-emote-menu-search">
        <Search />
        <input
          ref={searchInput}
          className="zenx-emote-menu-search-input"
          value={query}
          placeholder="emotes"
          onChange={(event) => onQueryChange(event.target.value)}
        />
        <kbd>ESC</kbd>
      </label>
    </>
  );
}
