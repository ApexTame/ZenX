import { asRecord } from '~/common/objects';

export async function getPusherSocketUrl(clientId: string, signal: AbortSignal): Promise<string> {
  const response = await fetch('https://web.kick.com/api/v1/realtime/connection', {
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-App-Platform': 'web',
    },
    body: JSON.stringify({
      client: { id: clientId, type: 'web' },
      capabilities: { accepted_providers: [{ provider: 'pusher' }] },
    }),
    signal,
  });
  if (!response.ok) throw new Error(`Could not load chat connection settings (${response.status}).`);

  const envelope = asRecord(await response.json());
  const descriptor = asRecord(envelope?.data) ?? envelope;
  if (descriptor?.mode !== 'websocket' || !Array.isArray(descriptor.connections))
    throw new Error('Kick did not provide a supported chat connection.');

  for (const value of descriptor.connections) {
    const connection = asRecord(value);
    const credentials = asRecord(connection?.credentials);
    const key = credentials?.app_key;
    const cluster = credentials?.cluster;
    if (
      connection?.provider !== 'pusher' ||
      typeof key !== 'string' ||
      !/^[a-z\d_-]{1,256}$/iu.test(key) ||
      typeof cluster !== 'string' ||
      !/^[a-z\d]+(?:-[a-z\d]+)*$/u.test(cluster)
    )
      continue;

    const url = new URL(`wss://ws-${cluster}.pusher.com/app/${key}`);
    url.search = new URLSearchParams({ protocol: '7', client: 'js', version: '8.4.0-rc2', flash: 'false' }).toString();
    return url.href;
  }
  throw new Error('Kick did not provide valid Pusher connection settings.');
}
