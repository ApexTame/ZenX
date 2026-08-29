import type { RefObject } from 'react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useFollowedChannels } from '~/composables/useFollowedChannels';
import { SidebarFollowingResults } from '~/modules/sidebar-following-tools/SidebarFollowingResults';
import { SidebarFollowingSearch } from '~/modules/sidebar-following-tools/SidebarFollowingSearch';

interface SidebarFollowingFeatureProps {
  inputRef: RefObject<HTMLInputElement | null>;
  isVisible: boolean;
  onQueryChange: (query: string) => void;
  resultsHost: HTMLElement | null;
}

export function SidebarFollowingFeature({
  inputRef,
  isVisible,
  onQueryChange,
  resultsHost,
}: SidebarFollowingFeatureProps): React.JSX.Element {
  const [query, setQuery] = useState('');
  const { channels, hasError, isLoading, loadChannels } = useFollowedChannels();
  const activeQuery = isVisible ? query.trim() : '';

  const updateQuery = (nextQuery: string): void => {
    setQuery(nextQuery);
    onQueryChange(nextQuery);
    if (nextQuery.trim()) loadChannels();
  };

  return (
    <>
      <SidebarFollowingSearch inputRef={inputRef} isVisible={isVisible} query={query} onQueryChange={updateQuery} />
      {resultsHost
        ? createPortal(
            <SidebarFollowingResults
              channels={channels}
              hasError={hasError}
              isLoading={isLoading}
              query={activeQuery}
            />,
            resultsHost,
          )
        : null}
    </>
  );
}
