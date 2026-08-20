import { Categorys } from '~/app/settings/settings';
import { DefineModule } from '~/common/DefineModule';
import { audioCompressor } from '~/modules/audio-compressor/audioCompressor';
import { mountAudioCompressorButton } from '~/modules/audio-compressor/mountAudioCompressorButton';

const category: [number, string] = [Categorys.Video, 'Audio'];
const disabledIf = { setting: 'audio-compressor', equals: false };

export const Modules = {
  'audio-compressor': DefineModule('TOGGLE', {
    category,
    label: 'Audio Compressor',
    description: 'Add an audio boost control to the Kick player.',
    defaultValue: false,
    effect: (enabled): (() => void) | undefined => {
      if (!enabled) return undefined;

      const stopCompressor = audioCompressor.start(document);
      const unmountButton = mountAudioCompressorButton(document);

      return (): void => {
        unmountButton();
        stopCompressor();
      };
    },
  }),
  'audio-compressor-gain': DefineModule('SLIDER', {
    category,
    label: 'Compressor Loudness',
    description: 'Adjust the output gain after compression.',
    defaultValue: 100,
    disabledIf,
    options: { min: 0, max: 200, step: 5, unit: '%' },
    effect: (gain): void => audioCompressor.updateConfiguration({ gain: gain / 100 }),
  }),
  'audio-compressor-threshold': DefineModule('SLIDER', {
    category,
    label: 'Compressor Threshold',
    description: 'Choose the level where compression starts reducing loud audio.',
    defaultValue: -50,
    disabledIf,
    options: { min: -100, max: 0, step: 1, unit: ' dB' },
    effect: (threshold): void => audioCompressor.updateConfiguration({ threshold }),
  }),
  'audio-compressor-knee': DefineModule('SLIDER', {
    category,
    label: 'Compressor Knee',
    description: 'Control how smoothly compression transitions around the threshold.',
    defaultValue: 40,
    disabledIf,
    options: { min: 0, max: 40, step: 1, unit: ' dB' },
    effect: (knee): void => audioCompressor.updateConfiguration({ knee }),
  }),
  'audio-compressor-ratio': DefineModule('SLIDER', {
    category,
    label: 'Compressor Ratio',
    description: 'Set how strongly audio above the threshold is compressed.',
    defaultValue: 12,
    disabledIf,
    options: { min: 1, max: 20, step: 1, unit: ':1' },
    effect: (ratio): void => audioCompressor.updateConfiguration({ ratio }),
  }),
  'audio-compressor-attack': DefineModule('SLIDER', {
    category,
    label: 'Compressor Attack',
    description: 'Set how quickly compression reacts to loud audio.',
    defaultValue: 0,
    disabledIf,
    options: { min: 0, max: 1000, step: 10, unit: ' ms' },
    effect: (attack): void => audioCompressor.updateConfiguration({ attack: attack / 1000 }),
  }),
  'audio-compressor-release': DefineModule('SLIDER', {
    category,
    label: 'Compressor Release',
    description: 'Set how quickly normal gain returns after loud audio ends.',
    defaultValue: 250,
    disabledIf,
    options: { min: 0, max: 1000, step: 10, unit: ' ms' },
    effect: (release): void => audioCompressor.updateConfiguration({ release: release / 1000 }),
  }),
};
