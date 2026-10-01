import { useWheelVolume } from '~/modules/volume-on-mouse-wheel/useWheelVolume';

export function VolumePopup({ player, video }: { player: HTMLElement; video: HTMLVideoElement }): React.JSX.Element {
  const { percentage, visible } = useWheelVolume(player, video);
  return (
    <div className={`zenx-volume-popup${visible ? ' visible' : ''}`}>
      <span className="zenx-volume-popup-value">{percentage}%</span>
      <div className="zenx-volume-popup-track">
        <span className="zenx-volume-popup-fill" style={{ transform: `translateX(${percentage - 100}%)` }} />
      </div>
    </div>
  );
}
