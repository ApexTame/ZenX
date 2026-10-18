import SettingsApp from '~/app/settings/App';
import { useSite } from '~/app/site/useSite';
import { modules } from '~/modules/moduleRegistry';
import '~/assets/Scss/settings/settings.scss';

export function SiteApp(): React.JSX.Element | null {
  const ready = useSite();
  return ready ? <SettingsApp modules={modules} /> : null;
}
