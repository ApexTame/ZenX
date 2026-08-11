import { waitForKickAuthorization } from '~/lib/kickAuth';

function getXsrfToken(): string {
  if (typeof document === 'undefined') return '';
  const value = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/u)?.[1];
  return value ? decodeURIComponent(value) : '';
}

export async function kickApiRequest(url: string, options: RequestInit, signal?: AbortSignal): Promise<Response> {
  const authorization = await waitForKickAuthorization();
  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-App-Platform': 'web',
      'X-XSRF-TOKEN': getXsrfToken(),
      ...(authorization ? { Authorization: authorization } : {}),
      ...options.headers,
    },
    signal,
  });

  if (!response.ok) throw new Error(`Kick API request failed (${response.status}).`);
  return response;
}
