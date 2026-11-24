import { useWheelVolume } from '~/modules/video/volume-on-mouse-wheel/useWheelVolume';
import type { VolumePlayer } from '~/modules/video/volume-on-mouse-wheel/useWheelVolume';

export function VolumePopup({ host, player }: { host: HTMLElement; player: VolumePlayer }): React.JSX.Element {
  const { popupRef, valueRef, fillRef } = useWheelVolume(host, player);

  return (
    <div ref={popupRef} className="zenx-volume-popup">
      <span ref={valueRef} className="zenx-volume-value" />
      <div className="zenx-volume-track">
        <span ref={fillRef} className="zenx-volume-fill" style={{ transform: 'translateX(-100%)' }} />
      </div>
    </div>
  );
}
