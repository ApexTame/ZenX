import { getKickRoute } from '~/common/kickRoute';
import { defineModules, slider, toggle } from '~/modules/moduleDefinition';
import { mountControl } from '~/modules/mountComponent';
import { autoRestartDelaySettingId, startAutoRestart } from '~/modules/video/restart-player/autoRestart';
import { RestartPlayerButton } from '~/modules/video/restart-player/components/RestartPlayerButton';
import '~/assets/Scss/modules/refresh-stream.scss';

function mountRestartPlayerButton(pageDocument: Document = document): () => void {
  const lifetime = new AbortController();
  const unmount = mountControl(pageDocument, {
    id: 'refresh-stream',
    target: 'player',
    order: 15,
    visible: () =>
      getKickRoute(pageDocument.location.pathname, pageDocument.location.search, pageDocument.location.hostname)
        .kind === 'channel',
    content: (host) => <RestartPlayerButton host={host} signal={lifetime.signal} />,
  });

  return (): void => {
    lifetime.abort();
    unmount();
  };
}

export default defineModules(['Video', 'Player'], {
  'refresh-stream': toggle({
    label: 'Restart Player Button',
    description: 'Adds a button to restart the live player without reloading the page.',
    start: () => mountRestartPlayerButton(),
  }),
  'auto-restart-player': toggle({
    label: 'Auto Restart Player',
    description: 'Restarts live streams that fall too far behind.',
    start: startAutoRestart,
    children: {
      [autoRestartDelaySettingId]: slider({
        label: 'Auto Restart Delay',
        description: 'Sets the stream delay that triggers a restart.',
        defaultValue: 10,
        min: 5,
        max: 60,
        step: 1,
        unit: 's',
      }),
    },
  }),
});
