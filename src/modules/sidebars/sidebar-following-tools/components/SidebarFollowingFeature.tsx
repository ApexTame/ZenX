import { ComponentPortal } from '~/modules/mountComponent';
import { useSidebarFollowingSearch } from '~/modules/sidebars/sidebar-following-tools/useSidebarFollowingSearch';
import { useFollowedChannels } from '~/composables/useFollowedChannels';
import { SidebarFollowingResults } from '~/modules/sidebars/sidebar-following-tools/components/SidebarFollowingResults';
import { SidebarFollowingSearch } from '~/modules/sidebars/sidebar-following-tools/components/SidebarFollowingSearch';

export function SidebarFollowingFeature(): React.JSX.Element {
  const { inputRef, query, hosts, updateQuery } = useSidebarFollowingSearch();
  const { channels, hasError, isLoading, loadChannels } = useFollowedChannels();
  const activeQuery = hosts.visible ? query.trim() : '';

  const changeQuery = (nextQuery: string): void => {
    updateQuery(nextQuery);
    if (nextQuery.trim()) loadChannels();
  };

  return (
    <>
      {hosts.search && (
        <ComponentPortal target={hosts.search} before={hosts.before}>
          <SidebarFollowingSearch
            inputRef={inputRef}
            isVisible={hosts.visible}
            query={query}
            onQueryChange={changeQuery}
          />
        </ComponentPortal>
      )}
      {hosts.results ? (
        <ComponentPortal target={hosts.results}>
          <SidebarFollowingResults channels={channels} hasError={hasError} isLoading={isLoading} query={activeQuery} />
        </ComponentPortal>
      ) : null}
    </>
  );
}
