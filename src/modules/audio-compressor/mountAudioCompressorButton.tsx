import { mountModuleControl } from '~/modules/mountModuleControl';
import AudioCompressorButton from '~/modules/audio-compressor/AudioCompressorButton';

export function mountAudioCompressorButton(pageDocument: Document): () => void {
  return mountModuleControl(pageDocument, {
    id: 'zenx-audio-compressor-root',
    getAnchor: (): HTMLElement | null => pageDocument.querySelector('[data-testid="video-player-pip"]'),
    render: () => <AudioCompressorButton />,
  });
}
