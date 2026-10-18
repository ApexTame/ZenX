import { StrictMode } from 'react';
import SettingsApp from '~/app/settings/App';
import { mountComponent } from '~/modules/mountComponent';
import { openSettings } from '~/store/settings';
import '~/assets/Scss/settings/settings.scss';

openSettings();
mountComponent(
  null,
  <StrictMode>
    <SettingsApp modules={{}} />
  </StrictMode>,
);
