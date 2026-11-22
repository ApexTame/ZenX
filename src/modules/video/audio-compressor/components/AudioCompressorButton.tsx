import AudioIcon from '~/assets/Icons/ModuleIcons/AudioIcon';
import { useSyncExternalStore } from 'react';
import { Tooltip } from '~/UI/Tooltip';
import Slider from '~/app/settings/components/inputs/Slider';
import { getCompressorPlayer } from '~/modules/video/audio-compressor/audioCompressor';
import '~/assets/Scss/modules/audio-compressor.scss';

const formatGain = (value: number): string => `${Math.round(value)}%`;

export default function AudioCompressorButton({ video }: { video: HTMLVideoElement }): React.JSX.Element {
  const player = getCompressorPlayer(video);
  const snapshot = useSyncExternalStore(player.subscribe, player.getSnapshot, player.getSnapshot);
  const label = snapshot.available
    ? `${snapshot.active ? 'Disable' : 'Enable'} Audio Compressor`
    : 'Audio Compressor is unavailable for this video';
  const tooltip = snapshot.shortcut ? `${label} (${snapshot.shortcut})` : label;
  const setGain = (value: number): void => player.setGain(value / 100);

  return (
    <div className="zenx-audio-compressor-control">
      <Tooltip variant="player" content={tooltip} placement="top">
        <button
          type="button"
          className="zenx-audio-compressor-button"
          aria-label={label}
          aria-pressed={snapshot.active}
          disabled={!snapshot.available}
          onClick={player.toggle}
        >
          <AudioIcon aria-hidden="true" slashed={!snapshot.active} />
        </button>
      </Tooltip>
      {snapshot.active && snapshot.gainEnabled && snapshot.minGain < snapshot.maxGain ? (
        <Tooltip variant="player" content="Gain Control" placement="top">
          <div className="zenx-audio-compressor-gain">
            <Slider
              value={snapshot.gain * 100}
              label="Compressor Gain"
              min={snapshot.minGain * 100}
              max={snapshot.maxGain * 100}
              step={1}
              disabled={false}
              formatValue={formatGain}
              onPreview={(value) => player.setGain(value / 100, true)}
              onChange={setGain}
            />
          </div>
        </Tooltip>
      ) : null}
    </div>
  );
}
