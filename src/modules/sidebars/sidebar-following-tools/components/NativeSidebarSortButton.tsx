import ArrowDownUpIcon from '~/assets/Icons/ControlIcons/ArrowDownUpIcon';

interface NativeSidebarSortButtonProps {
  ascending: boolean;
  onToggle: () => void;
}

export function NativeSidebarSortButton({ ascending, onToggle }: NativeSidebarSortButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      className="zenx-sidebar-viewer-sort"
      title={`Sort viewers ${ascending ? 'high to low' : 'low to high'}`}
      onClick={onToggle}
    >
      <span>Viewers ({ascending ? 'low to high' : 'high to low'})</span>
      <ArrowDownUpIcon aria-hidden="true" />
    </button>
  );
}
