import { createElement } from 'react';
import { Categorys } from '~/app/settings/settings';
import { getPlayerVideo } from '~/composables/usePlayerHost';
import { DefineModule } from '~/modules/moduleDefinition';
import { mountControl } from '~/modules/mountComponent';
import { audioCompressor } from '~/modules/audio-compressor/audioCompressor';
import AudioCompressorButton from '~/modules/audio-compressor/components/AudioCompressorButton';
import CompressorShortcut from '~/modules/audio-compressor/components/CompressorShortcut';

const category: [number, string] = [Categorys.Video, 'Audio'];
const disabledIf = { setting: 'audio-compressor', equals: false };

export const Modules = {
  'audio-compressor': DefineModule('TOGGLE', {
    category,
    label: 'Audio Compressor',
    description: 'Adds a compressor button to the player.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => {
      if (!enabled) return undefined;

      const stopCompressor = audioCompressor.start(document);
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
  }),
  'audio-compressor-default': DefineModule('TOGGLE', {
    category,
    label: 'Enable Compression by Default',
    description: 'Start players with compression on.',
    defaultValue: false,
    disabledIf,
    effect: (enabledByDefault): void => audioCompressor.updateConfiguration({ enabledByDefault }),
  }),
  'audio-compressor-gain-enabled': DefineModule('TOGGLE', {
    category,
    label: 'Compressor Gain Control',
    description: 'Show a gain slider during compression.',
    defaultValue: false,
    disabledIf,
    effect: (gainEnabled): void => audioCompressor.updateConfiguration({ gainEnabled }),
  }),
  'audio-compressor-force-volume': DefineModule('TOGGLE', {
    category,
    label: 'Use Gain Instead of Volume',
    description: 'Replace player volume with gain during compression.',
    defaultValue: false,
    disabledIf,
    effect: (forceVolume): void => audioCompressor.updateConfiguration({ forceVolume }),
  }),
  'audio-compressor-shortcut': DefineModule('TEXT', {
    category,
    label: 'Compressor Shortcut',
    description: 'Shortcut to turn compression on or off.',
    defaultValue: '',
    disabledIf,
    input: CompressorShortcut,
    effect: (shortcut): void => audioCompressor.updateConfiguration({ shortcut }),
  }),
  'audio-compressor-gain-scroll': DefineModule('SELECT', {
    category,
    label: 'Gain on Mouse Wheel',
    description: 'Scroll to adjust gain using Player Volume Step.',
    defaultValue: '0',
    disabledIf,
    options: [
      { label: 'Disabled', value: '0', description: 'Use the gain slider.' },
      { label: 'Enabled', value: '1', description: 'Scroll over the player.' },
      { label: 'Right-Click', value: '2', description: 'Hold right-click while scrolling.' },
      { label: 'Alt', value: '3', description: 'Hold Alt while scrolling.' },
      { label: 'Alt + Right-Click', value: '4', description: 'Hold Alt and right-click while scrolling.' },
      { label: 'Shift', value: '5', description: 'Hold Shift while scrolling.' },
      {
        label: 'Shift + Right-Click',
        value: '6',
        description: 'Hold Shift and right-click while scrolling.',
      },
      { label: 'Ctrl', value: '7', description: 'Hold Ctrl while scrolling.' },
      { label: 'Ctrl + Right-Click', value: '8', description: 'Hold Ctrl and right-click while scrolling.' },
    ],
    effect: (gainScroll): void => audioCompressor.updateConfiguration({ gainScroll: Number(gainScroll) }),
  }),
  'audio-compressor-gain': DefineModule('SLIDER', {
    category,
    label: 'Default Compressor Gain',
    description: 'Starting gain for each player.',
    defaultValue: 100,
    disabledIf,
    options: { min: 0, max: 1000, step: 1, unit: '%' },
    effect: (gain): void => audioCompressor.updateConfiguration({ gain: gain / 100 }),
  }),
  'audio-compressor-gain-min': DefineModule('SLIDER', {
    category,
    label: 'Minimum Compressor Gain',
    description: 'Lowest available gain.',
    defaultValue: 0,
    disabledIf,
    options: { min: 0, max: 100, step: 1, unit: '%' },
    effect: (minGain): void => audioCompressor.updateConfiguration({ minGain: minGain / 100 }),
  }),
  'audio-compressor-gain-max': DefineModule('SLIDER', {
    category,
    label: 'Maximum Compressor Gain',
    description: 'Highest available gain.',
    defaultValue: 200,
    disabledIf,
    options: { min: 100, max: 1000, step: 1, unit: '%' },
    effect: (maxGain): void => audioCompressor.updateConfiguration({ maxGain: maxGain / 100 }),
  }),
  'audio-compressor-threshold': DefineModule('SLIDER', {
    category,
    label: 'Compressor Threshold',
    description: 'Volume level where compression starts.',
    defaultValue: -50,
    disabledIf,
    options: { min: -100, max: 0, step: 1, unit: ' dB' },
    effect: (threshold): void => audioCompressor.updateConfiguration({ threshold }),
  }),
  'audio-compressor-knee': DefineModule('SLIDER', {
    category,
    label: 'Compressor Knee',
    description: 'How gradually compression starts.',
    defaultValue: 40,
    disabledIf,
    options: { min: 0, max: 40, step: 1, unit: ' dB' },
    effect: (knee): void => audioCompressor.updateConfiguration({ knee }),
  }),
  'audio-compressor-ratio': DefineModule('SLIDER', {
    category,
    label: 'Compressor Ratio',
    description: 'Compression strength.',
    defaultValue: 12,
    disabledIf,
    options: { min: 1, max: 20, step: 1, unit: ':1' },
    effect: (ratio): void => audioCompressor.updateConfiguration({ ratio }),
  }),
  'audio-compressor-attack': DefineModule('SLIDER', {
    category,
    label: 'Compressor Attack',
    description: 'How quickly compression starts.',
    defaultValue: 0,
    disabledIf,
    options: { min: 0, max: 1000, step: 1, unit: ' ms' },
    effect: (attack): void => audioCompressor.updateConfiguration({ attack: attack / 1000 }),
  }),
  'audio-compressor-release': DefineModule('SLIDER', {
    category,
    label: 'Compressor Release',
    description: 'How quickly compression stops.',
    defaultValue: 250,
    disabledIf,
    options: { min: 0, max: 1000, step: 1, unit: ' ms' },
    effect: (release): void => audioCompressor.updateConfiguration({ release: release / 1000 }),
  }),
};
