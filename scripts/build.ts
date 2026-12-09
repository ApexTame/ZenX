import { build } from 'vite';
import { r } from '../vite.utils.ts';

for (const mode of ['chrome', 'firefox']) {
  for (const configFile of ['vite.config.mts', 'vite.config.background.mts', 'vite.config.content.mts']) {
    await build({ configFile: r(configFile), mode });
  }
}
