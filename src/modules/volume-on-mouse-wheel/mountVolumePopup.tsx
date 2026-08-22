import { createRoot, type Root } from 'react-dom/client';

import { VolumePopup } from '~/modules/volume-on-mouse-wheel/VolumePopup';

export interface VolumePopupController {
  remove: () => void;
  show: (volume: number) => void;
}

export function mountVolumePopup(player: HTMLElement): VolumePopupController {
  const pageWindow = player.ownerDocument.defaultView;
  const container = player.ownerDocument.createElement('div');
  const root: Root = createRoot(container);
  let hideTimer = 0;
  let percentage = 0;

  container.className = 'zenx-volume-popup-root';
  player.append(container);

  const render = (visible: boolean): void => {
    root.render(<VolumePopup percentage={percentage} visible={visible} />);
  };

  const hide = (): void => render(false);
  render(false);

  return {
    show: (volume): void => {
      percentage = Math.round(Math.min(1, Math.max(0, volume)) * 100);
      render(true);

      if (!pageWindow) return;
      pageWindow.clearTimeout(hideTimer);
      hideTimer = pageWindow.setTimeout(hide, 900);
    },
    remove: (): void => {
      if (pageWindow) pageWindow.clearTimeout(hideTimer);
      root.unmount();
      container.remove();
    },
  };
}
