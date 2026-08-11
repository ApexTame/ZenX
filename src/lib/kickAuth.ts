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

export function waitForKickAuthorization(timeoutMilliseconds = 3_000): Promise<string | null> {
  if (authorization) return Promise.resolve(authorization);

  return new Promise((resolve) => {
    const listener = (value: string): void => {
      clearTimeout(timer);
      authorizationListeners.delete(listener);
      resolve(value);
    };

    authorizationListeners.add(listener);
    const timer = setTimeout(() => {
      authorizationListeners.delete(listener);
      resolve(authorization);
    }, timeoutMilliseconds);
  });
}
