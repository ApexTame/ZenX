import { mountControl } from '~/modules/mountComponent';
import AudioCompressorButton from '~/modules/audio-compressor/components/AudioCompressorButton';

export function mountAudioCompressorButton(pageDocument: Document): () => void {
  return mountControl(pageDocument, {
    id: 'audio-compressor',
    target: 'player',
    order: 40,
    content: <AudioCompressorButton />,
  });
}
