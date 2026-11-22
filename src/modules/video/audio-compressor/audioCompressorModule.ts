import { createElement } from 'react';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { defineModule, select, slider, text, toggle } from '~/modules/moduleDefinition';
import { mountControl } from '~/modules/mountComponent';
import { startAudioCompressor, updateAudioCompressor } from '~/modules/video/audio-compressor/audioCompressor';
import AudioCompressorButton from '~/modules/video/audio-compressor/components/AudioCompressorButton';
import CompressorShortcut from '~/modules/video/audio-compressor/components/CompressorShortcut';

export default defineModule('audio-compressor', ['Video', 'Audio'], {
  label: 'Audio Compressor',
  description: 'Adds a compressor button to the player.',
  defaultValue: true,
  start: () => {
    const stopCompressor = startAudioCompressor(document);
    const unmountButton = mountControl(document, {
      id: 'audio-compressor',
      target: 'player',
      order: 40,
      content: (host) => {
        const video = getPlayerVideo(host);
        return video ? createElement(AudioCompressorButton, { video }) : null;
      },
    });
    return (): void => {
      unmountButton();
      stopCompressor();
    };
  },
  children: {
    'audio-compressor-default': toggle({
      label: 'Enable Compression by Default',
      description: 'Start players with compression on.',
      effect: (enabledByDefault) => updateAudioCompressor({ enabledByDefault }),
    }),
    'audio-compressor-gain-enabled': toggle({
      label: 'Compressor Gain Control',
      description: 'Show a gain slider during compression.',
      effect: (gainEnabled) => updateAudioCompressor({ gainEnabled }),
      children: {
        'audio-compressor-force-volume': toggle({
          label: 'Use Gain Instead of Volume',
          description: 'Replace player volume with gain during compression.',
          effect: (forceVolume) => updateAudioCompressor({ forceVolume }),
        }),
        'audio-compressor-gain-scroll': select({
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
          effect: (gainScroll) => updateAudioCompressor({ gainScroll: Number(gainScroll) }),
        }),
        'audio-compressor-gain': slider({
          label: 'Default Compressor Gain',
          description: 'Starting gain for each player.',
          defaultValue: 100,
          min: 0,
          max: 1000,
          step: 1,
          unit: '%',
          effect: (gain) => updateAudioCompressor({ gain: gain / 100 }),
        }),
        'audio-compressor-gain-min': slider({
          label: 'Minimum Compressor Gain',
          description: 'Lowest available gain.',
          defaultValue: 0,
          min: 0,
          max: 100,
          step: 1,
          unit: '%',
          effect: (minGain) => updateAudioCompressor({ minGain: minGain / 100 }),
        }),
        'audio-compressor-gain-max': slider({
          label: 'Maximum Compressor Gain',
          description: 'Highest available gain.',
          defaultValue: 200,
          min: 100,
          max: 1000,
          step: 1,
          unit: '%',
          effect: (maxGain) => updateAudioCompressor({ maxGain: maxGain / 100 }),
        }),
      },
    }),
    'audio-compressor-shortcut': text({
      label: 'Compressor Shortcut',
      description: 'Shortcut to turn compression on or off.',
      defaultValue: '',
      input: CompressorShortcut,
      effect: (shortcut) => updateAudioCompressor({ shortcut }),
    }),
    'audio-compressor-threshold': slider({
      label: 'Compressor Threshold',
      description: 'Volume level where compression starts.',
      defaultValue: -50,
      min: -100,
      max: 0,
      step: 1,
      unit: ' dB',
      effect: (threshold) => updateAudioCompressor({ threshold }),
    }),
    'audio-compressor-knee': slider({
      label: 'Compressor Knee',
      description: 'How gradually compression starts.',
      defaultValue: 40,
      min: 0,
      max: 40,
      step: 1,
      unit: ' dB',
      effect: (knee) => updateAudioCompressor({ knee }),
    }),
    'audio-compressor-ratio': slider({
      label: 'Compressor Ratio',
      description: 'Compression strength.',
      defaultValue: 12,
      min: 1,
      max: 20,
      step: 1,
      unit: ':1',
      effect: (ratio) => updateAudioCompressor({ ratio }),
    }),
    'audio-compressor-attack': slider({
      label: 'Compressor Attack',
      description: 'How quickly compression starts.',
      defaultValue: 0,
      min: 0,
      max: 1000,
      step: 1,
      unit: ' ms',
      effect: (attack) => updateAudioCompressor({ attack: attack / 1000 }),
    }),
    'audio-compressor-release': slider({
      label: 'Compressor Release',
      description: 'How quickly compression stops.',
      defaultValue: 250,
      min: 0,
      max: 1000,
      step: 1,
      unit: ' ms',
      effect: (release) => updateAudioCompressor({ release: release / 1000 }),
    }),
  },
});
