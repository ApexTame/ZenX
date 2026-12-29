import { appendSiteScript, devEntry } from './siteScript';

// Runs in the page's MAIN world in dev mode so Firefox evaluates `/@zenx/dev.js` under Kick's principal.
if (devEntry && !document.getElementById('zenx-extension')) appendSiteScript(devEntry);
