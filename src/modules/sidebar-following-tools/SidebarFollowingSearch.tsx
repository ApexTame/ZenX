import type { RefObject } from 'react';
import CloseIcon from '~/assets/Icons/ControlIcons/CloseIcon';
import SearchIcon from '~/assets/Icons/ControlIcons/SearchIcon';

interface SidebarFollowingSearchProps {
  inputRef: RefObject<HTMLInputElement | null>;
  isVisible: boolean;
  query: string;
  onQueryChange: (query: string) => void;
}

export function SidebarFollowingSearch({
  inputRef,
  isVisible,
  query,
  onQueryChange,
}: SidebarFollowingSearchProps): React.JSX.Element | null {
  if (!isVisible) return null;

  return (
    <div className="zenx-sidebar-following-search">
      <SearchIcon />
      <input
        ref={inputRef}
        value={query}
        aria-label="Search followed channels"
        placeholder="Search"
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          onQueryChange('');
          event.currentTarget.blur();
        }}
      />
      {query ? (
        <button aria-label="Clear followed channel search" title="Clear search" onClick={() => onQueryChange('')}>
          <CloseIcon />
        </button>
      ) : null}
    </div>
  );
}
