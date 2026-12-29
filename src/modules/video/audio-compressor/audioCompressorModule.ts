import ShortcutInput from '~/app/settings/components/inputs/ShortcutInput';
import { defineModule, select, slider, text, toggle } from '~/modules/moduleDefinition';
import { startAudioCompressor } from '~/modules/video/audio-compressor/audioCompressor';
import { compressorRanges, compressorSettingIds } from '~/modules/video/audio-compressor/compressorConfig';

export default defineModule('audio-compressor', ['Video', 'Audio'], {
  label: 'Audio Compressor',
  description: 'Adds a compressor button to the player.',
  defaultValue: true,
  start: () => startAudioCompressor(),
  children: {
    [compressorSettingIds.enabledByDefault]: toggle({
      label: 'Enable Compression by Default',
      description: 'Start players with compression on.',
    }),
    [compressorSettingIds.gainEnabled]: toggle({
      label: 'Compressor Gain Control',
      description: 'Show a gain slider during compression.',
      children: {
        [compressorSettingIds.forceVolume]: toggle({
          label: 'Use Gain Instead of Volume',
          description: 'Replace player volume with gain during compression.',
        }),
        [compressorSettingIds.gainScroll]: select({
          label: 'Gain on Mouse Wheel',
          description: 'Scroll to adjust gain using Player Volume Step.',
          defaultValue: '0',
          options: [
            { label: 'Disabled', value: '0', description: 'Use the gain slider.' },
            { label: 'Enabled', value: '1', description: 'Scroll over the player.' },
            { label: 'Right-Click', value: '2', description: 'Hold right-click while scrolling.' },
            { label: 'Alt', value: '3', description: 'Hold Alt while scrolling.' },
            { label: 'Alt + Right-Click', value: '4', description: 'Hold Alt and right-click while scrolling.' },
            { label: 'Shift', value: '5', description: 'Hold Shift while scrolling.' },
            { label: 'Shift + Right-Click', value: '6', description: 'Hold Shift and right-click while scrolling.' },
            { label: 'Ctrl', value: '7', description: 'Hold Ctrl while scrolling.' },
            { label: 'Ctrl + Right-Click', value: '8', description: 'Hold Ctrl and right-click while scrolling.' },
          ],
        }),
        [compressorSettingIds.gain]: slider({
          label: 'Default Compressor Gain',
          description: 'Starting gain for each player.',
          ...compressorRanges.gain,
          step: 1,
          unit: '%',
        }),
        [compressorSettingIds.minGain]: slider({
          label: 'Minimum Compressor Gain',
          description: 'Lowest available gain.',
          ...compressorRanges.minGain,
          step: 1,
          unit: '%',
        }),
        [compressorSettingIds.maxGain]: slider({
          label: 'Maximum Compressor Gain',
          description: 'Highest available gain.',
          ...compressorRanges.maxGain,
          step: 1,
          unit: '%',
        }),
      },
    }),
    [compressorSettingIds.shortcut]: text({
      label: 'Compressor Shortcut',
      description: 'Shortcut to turn compression on or off.',
      placeholder: 'A',
      defaultValue: '',
      input: ShortcutInput,
    }),
    [compressorSettingIds.threshold]: slider({
      label: 'Compressor Threshold',
      description: 'Volume level where compression starts.',
      ...compressorRanges.threshold,
      step: 1,
      unit: ' dB',
    }),
    [compressorSettingIds.knee]: slider({
      label: 'Compressor Knee',
      description: 'How gradually compression starts.',
      ...compressorRanges.knee,
      step: 1,
      unit: ' dB',
    }),
    [compressorSettingIds.ratio]: slider({
      label: 'Compressor Ratio',
      description: 'Compression strength.',
      ...compressorRanges.ratio,
      step: 1,
      unit: ':1',
    }),
    [compressorSettingIds.attack]: slider({
      label: 'Compressor Attack',
      description: 'How quickly compression starts.',
      ...compressorRanges.attack,
      step: 1,
      unit: ' ms',
    }),
    [compressorSettingIds.release]: slider({
      label: 'Compressor Release',
      description: 'How quickly compression stops.',
      ...compressorRanges.release,
      step: 1,
      unit: ' ms',
    }),
  },
});
