import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import type { RefObject } from 'react';
import { openSettings } from '~/store/settings';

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
  const showSettings = (): void => {
    onClose();
    openSettings();
  };

  return (
    <>
      <div className="zenx-emote-menu-header">
        <button className="zenx-emote-menu-logo" aria-label="Open ZenX settings" onClick={showSettings}>
          <ZenXIcon />
        </button>
        <button className="zenx-emote-menu-close" aria-label="Close emote menu" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
      <label className="zenx-emote-menu-search">
        <SearchIcon />
        <input
          ref={searchInput}
          className="zenx-emote-menu-search-input"
          value={query}
          placeholder="Search emotes"
          aria-label="Search emotes"
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </label>
    </>
  );
}
