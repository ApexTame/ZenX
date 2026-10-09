const endpoint = import.meta.env.VITE_ZENX_DEV_ENDPOINT;

async function streamUpdates(port: chrome.runtime.Port, signal: AbortSignal): Promise<void> {
  const response = await fetch(`${endpoint}/events`, { signal, cache: 'no-store' });
  if (!response.ok || !response.body) throw new Error('ZenX dev watcher is unavailable.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) return;
      pending += decoder.decode(value, { stream: true });
      let separator = pending.indexOf('\n\n');
      while (separator !== -1) {
        const event = pending.slice(0, separator);
        pending = pending.slice(separator + 2);
        // Heartbeats also keep Chromium's development service worker alive.
        port.postMessage(event.startsWith('data: ') ? JSON.parse(event.slice(6)) : { heartbeat: true });
        separator = pending.indexOf('\n\n');
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function connectDevelopment(): void {
  chrome.runtime.onConnect.addListener((port): void => {
    if (port.name !== 'zenx-development' || port.sender?.id !== chrome.runtime.id) return;
    const controller = new AbortController();
    port.onDisconnect.addListener(() => controller.abort());
    void streamUpdates(port, controller.signal)
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) port.disconnect();
      });
  });
}
