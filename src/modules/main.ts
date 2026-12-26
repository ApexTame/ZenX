import './early';
import { mountSite } from '~/app/site/main';

const unmount = mountSite();

import.meta.hot?.dispose(unmount);
