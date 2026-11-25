import './early';
import { mountSite } from '~/app/site/main';

const unmount = mountSite();

if (import.meta.hot) {
  import.meta.hot.dispose(() => unmount());
}
