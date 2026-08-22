interface VolumePopupProps {
  percentage: number;
  visible: boolean;
}

export function VolumePopup({ percentage, visible }: VolumePopupProps): React.JSX.Element {
  return (
    <div className={`zenx-volume-popup${visible ? ' visible' : ''}`}>
      <span className="zenx-volume-popup-value">{percentage}%</span>
      <div className="zenx-volume-popup-track">
        <span className="zenx-volume-popup-fill" style={{ width: `${percentage}%` }} />
      </div>
    </div>
  );
}
