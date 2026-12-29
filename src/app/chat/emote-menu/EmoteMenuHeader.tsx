import { useEffect, useRef } from 'react';
import ZenXIcon from '~/assets/Icons/BrandIcons/ZenXIcon';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';
import { openSettings } from '~/store/settings';

interface EmoteMenuHeaderProps {
  query: string;
  onQueryChange: (query: string) => void;
  onClose: () => void;
}

export function EmoteMenuHeader({ query, onQueryChange, onClose }: EmoteMenuHeaderProps): React.JSX.Element {
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => searchInput.current?.focus(), []);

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
