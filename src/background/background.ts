import { log } from '~/lib/logger';

function connectDevReload(port: string): void {
  const endpoint = `http://127.0.0.1:${port}/@zenx/reload`;

  const listen = async (): Promise<void> => {
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      if (!response.ok || !response.body) throw new Error('Dev reload stream unavailable.');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        if (buffer.includes('data: reload')) {
          log.info('Extension entry changed; reloading ZenX...');
          setTimeout(() => chrome.runtime.reload(), 100);
          return;
        }
        if (buffer.length > 1_024) buffer = buffer.slice(-256);
      }
    } catch {
      // Dev server is offline; retry quietly until it comes back.
    }

    setTimeout(() => {
      listen();
    }, 2_000);
  };

  listen();
}

if (import.meta.env.VITE_ZENX_DEV_PORT) {
  connectDevReload(import.meta.env.VITE_ZENX_DEV_PORT);
}
