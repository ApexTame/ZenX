import ScreenshotIcon from '~/assets/Icons/ModuleIcons/ScreenshotIcon';
import { Tooltip } from '~/app/settings/components/Tooltip';

export type ScreenshotMode = 'save' | 'copy' | 'copy-save';

interface ScreenshotControlProps {
  mode: ScreenshotMode;
  onScreenshot: () => void;
}

function getScreenshotLabel(mode: ScreenshotMode): string {
  if (mode === 'save') return 'Save screenshot';
  if (mode === 'copy') return 'Copy screenshot';
  return 'Copy and save screenshot';
}

export default function ScreenshotControl({ mode, onScreenshot }: ScreenshotControlProps): React.JSX.Element {
  const label = getScreenshotLabel(mode);

  return (
    <Tooltip content={label} placement="top">
      <button className="zenx-screenshot-button" aria-label={label} onClick={onScreenshot}>
        <ScreenshotIcon aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
