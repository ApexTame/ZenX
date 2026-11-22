import { ComponentPortal } from '~/modules/mountComponent';
import { useSidebarFollowingSearch } from '~/modules/layout/sidebars/sidebar-following-tools/useSidebarFollowingSearch';
import { SidebarFollowingResults } from '~/modules/layout/sidebars/sidebar-following-tools/components/SidebarFollowingResults';
import { SidebarFollowingSearch } from '~/modules/layout/sidebars/sidebar-following-tools/components/SidebarFollowingSearch';

export function SidebarFollowingFeature(): React.JSX.Element {
  const { inputRef, query, hosts, channels, hasError, isLoading, updateQuery } = useSidebarFollowingSearch();
  const activeQuery = hosts.visible ? query.trim() : '';

  return (
    <>
      {hosts.search && (
        <ComponentPortal target={hosts.search} before={hosts.before}>
          <SidebarFollowingSearch
            inputRef={inputRef}
            isVisible={hosts.visible}
            query={query}
            onQueryChange={updateQuery}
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
