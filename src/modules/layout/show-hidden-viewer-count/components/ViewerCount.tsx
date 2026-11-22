import PeopleGroupIcon from '~/assets/Icons/Kick/PeopleGroupIcon';

interface ViewerCountProps {
  count: number;
}

export function ViewerCount({ count }: ViewerCountProps): React.JSX.Element {
  return (
    <div className="zenx-viewer-count">
      <PeopleGroupIcon aria-hidden="true" />
      <span className="zenx-viewer-count-number">{Intl.NumberFormat().format(count)}</span>
      <span>watching</span>
    </div>
  );
}
