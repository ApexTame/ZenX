import { useSyncExternalStore } from 'react';
import AudioIcon from '~/assets/Icons/ModuleIcons/AudioIcon';
import Slider from '~/app/settings/components/inputs/Slider';
import { formatShortcutDisplay } from '~/common/shortcut';
import type { CompressorSession } from '~/modules/video/audio-compressor/compressorSession';
import { Tooltip } from '~/UI/Tooltip';

interface AudioCompressorButtonProps {
  session: CompressorSession;
}

const formatGain = (value: number): string => `${Math.round(value)}%`;

export default function AudioCompressorButton({ session }: AudioCompressorButtonProps): React.JSX.Element {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const label = snapshot.available
    ? `${snapshot.active ? 'Disable' : 'Enable'} Audio Compressor`
    : 'Audio Compressor is unavailable for this video';
  const tooltip = snapshot.shortcut ? `${label} (${formatShortcutDisplay(snapshot.shortcut)})` : label;

  return (
    <div className="zenx-compressor">
      <Tooltip variant="player" content={tooltip} placement="top">
        <button
          type="button"
          className="zenx-compressor-button"
          aria-label={label}
          aria-pressed={snapshot.active}
          disabled={!snapshot.available}
          onClick={session.toggle}
        >
          <AudioIcon aria-hidden="true" slashed={!snapshot.active} />
        </button>
      </Tooltip>
      {snapshot.active && snapshot.gainEnabled && snapshot.minGain < snapshot.maxGain ? (
        <Tooltip variant="player" content="Gain Control" placement="top">
          <div className="zenx-compressor-gain">
            <Slider
              value={snapshot.gain * 100}
              label="Compressor Gain"
              min={snapshot.minGain * 100}
              max={snapshot.maxGain * 100}
              step={1}
              disabled={false}
              formatValue={formatGain}
              onPreview={(value) => session.setGain(value / 100, true)}
              onChange={(value) => session.setGain(value / 100)}
            />
          </div>
        </Tooltip>
      ) : null}
    </div>
  );
}
