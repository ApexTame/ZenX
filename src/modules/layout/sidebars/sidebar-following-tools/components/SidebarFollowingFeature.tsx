import { ComponentPortal } from '~/modules/mountComponent';
import { useSidebarFollowingSearch } from '~/modules/layout/sidebars/sidebar-following-tools/useSidebarFollowingSearch';
import { SidebarFollowingSearch } from '~/modules/layout/sidebars/sidebar-following-tools/components/SidebarFollowingSearch';

export function SidebarFollowingFeature(): React.JSX.Element | null {
  const { inputRef, query, host, visible, updateQuery } = useSidebarFollowingSearch();

  if (!host) return null;

  return (
    <ComponentPortal target={host.target} before={host.before}>
      <SidebarFollowingSearch inputRef={inputRef} isVisible={visible} query={query} onQueryChange={updateQuery} />
    </ComponentPortal>
  );
}
