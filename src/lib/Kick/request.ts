let authorization: string | null = null;
const authorizationListeners = new Set<(value: string) => void>();

function normalizeAuthorization(value: string): string | null {
  const token = value.trim().replace(/^Bearer\s+/iu, '');
  return token ? `Bearer ${token}` : null;
}

function getHeaderAuthorization(headers?: HeadersInit): string | null {
  if (!headers) return null;

  if (headers instanceof Headers) return headers.get('Authorization');
  if (Array.isArray(headers)) {
    return headers.find(([name]) => name.toLocaleLowerCase() === 'authorization')?.[1] ?? null;
  }

  const entry = Object.entries(headers).find(([name]) => name.toLocaleLowerCase() === 'authorization');
  return typeof entry?.[1] === 'string' ? entry[1] : null;
}

export function readRequestAuthorization(input: RequestInfo | URL, init?: RequestInit): string | null {
  return getHeaderAuthorization(init?.headers ?? (input instanceof Request ? input.headers : undefined));
}

export function captureKickAuthorization(value: string | null): void {
  if (!value) return;
  const nextAuthorization = normalizeAuthorization(value);
  if (!nextAuthorization || nextAuthorization === authorization) return;

  authorization = nextAuthorization;
  authorizationListeners.forEach((listener) => listener(nextAuthorization));
}

export function subscribeKickAuthorization(listener: (value: string) => void): () => void {
  authorizationListeners.add(listener);
  return (): void => {
    authorizationListeners.delete(listener);
  };
}

let authorizationInterceptorInstalled = false;

export function interceptKickAuthorization(): void {
  if (authorizationInterceptorInstalled) return;
  authorizationInterceptorInstalled = true;

  const nativeFetch = window.fetch;
  window.fetch = async function kickAuthorizationFetch(input, init): Promise<Response> {
    const requestAuthorization = readRequestAuthorization(input, init);
    const response = await nativeFetch.call(this, input, init);
    if (response.ok) captureKickAuthorization(requestAuthorization);
    return response;
  };
}

export function waitForKickAuthorization(timeoutMilliseconds = 3_000, signal?: AbortSignal): Promise<string | null> {
  signal?.throwIfAborted();
  if (authorization) return Promise.resolve(authorization);

  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      clearTimeout(timer);
      authorizationListeners.delete(listener);
      signal?.removeEventListener('abort', abort);
    };
    const listener = (value: string): void => {
      cleanup();
      resolve(value);
    };
    const abort = (): void => {
      cleanup();
      reject(signal?.reason);
    };

    authorizationListeners.add(listener);
    const timer = setTimeout(() => {
      cleanup();
      resolve(authorization);
    }, timeoutMilliseconds);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

function getXsrfToken(): string {
  if (typeof document === 'undefined') return '';
  const value = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/u)?.[1];
  return value ? decodeURIComponent(value) : '';
}

export async function kickApiRequest(url: string, options: RequestInit, signal?: AbortSignal): Promise<Response> {
  const effectiveSignal = signal ?? options.signal ?? undefined;
  const authorization = await waitForKickAuthorization(3_000, effectiveSignal);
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
    signal: effectiveSignal,
  });

  if (!response.ok) throw new Error(`Kick API request failed (${response.status}).`);
  return response;
}
