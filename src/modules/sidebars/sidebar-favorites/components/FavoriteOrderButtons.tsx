import ChevronDownIcon from '~/assets/Icons/ControlIcons/ChevronDownIcon';

interface FavoriteOrderButtonsProps {
  label: string;
  first: boolean;
  last: boolean;
  onMove: (direction: -1 | 1) => void;
}

export function FavoriteOrderButtons({ label, first, last, onMove }: FavoriteOrderButtonsProps): React.JSX.Element {
  return (
    <div className="zenx-favorite-order-buttons">
      <button aria-label={`Move ${label} up`} disabled={first} onClick={() => onMove(-1)}>
        <ChevronDownIcon className="up" />
      </button>
      <button aria-label={`Move ${label} down`} disabled={last} onClick={() => onMove(1)}>
        <ChevronDownIcon />
      </button>
    </div>
  );
}
