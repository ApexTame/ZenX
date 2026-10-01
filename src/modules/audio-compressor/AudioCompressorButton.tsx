import AudioIcon from '~/assets/Icons/ModuleIcons/AudioIcon';
import { useSyncExternalStore } from 'react';
import { Tooltip } from '~/app/settings/components/Tooltip';
import { audioCompressor } from '~/modules/audio-compressor/audioCompressor';
import '~/assets/Scss/modules/audio-compressor.scss';

export default function AudioCompressorButton(): React.JSX.Element {
  const snapshot = useSyncExternalStore(
    audioCompressor.subscribe,
    audioCompressor.getSnapshot,
    audioCompressor.getSnapshot,
  );
  const label = `${snapshot.active ? 'Disable' : 'Enable'} Audio Compressor`;

  return (
    <Tooltip content={label} placement="top">
      <button
        className="zenx-audio-compressor-button"
        aria-label={label}
        aria-pressed={snapshot.active}
        disabled={snapshot.transitioning}
        onClick={() => void audioCompressor.toggle()}
      >
        <AudioIcon aria-hidden="true" slashed={!snapshot.active} />
      </button>
    </Tooltip>
  );
}
