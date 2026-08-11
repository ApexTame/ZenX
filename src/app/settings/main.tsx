import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '~/app/settings/App';
import '~/assets/scss/settings/settings.scss';
import { openSettings } from '~/store/settings';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Settings root element was not found.');
}

openSettings();
createRoot(rootElement).render(
  <StrictMode>
    <App modules={{}} />
  </StrictMode>,
);
