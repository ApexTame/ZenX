import { fetchJson, fetchResponse, mergeHeaders, withTimeoutSignal } from '~/lib/http';
import type { FetchJsonOptions, FetchRequestOptions } from '~/lib/http';

export const KickApi = {
  origin: 'https://kick.com',
  webOrigin: 'https://web.kick.com',
  searchOrigin: 'https://search.kick.com',
} as const;

let authorization: string | null = null;
const authorizationListeners = new Set<(value: string) => void>();
const featureRequestHeaders = new WeakSet<Headers>();

function normalizeAuthorization(value: string): string | null {
  const token = /^Bearer[ \t]+([^\s,]+)$/iu.exec(value.trim())?.[1];
  return token ? `Bearer ${token}` : null;
}

function getHeaderAuthorization(headers?: HeadersInit): string | null {
  if (!headers) return null;

  if (headers instanceof Headers) return headers.get('Authorization');
  if (Array.isArray(headers)) {
    return headers.find(([name]) => name.toLowerCase() === 'authorization')?.[1] ?? null;
  }

  const entry = Object.entries(headers).find(([name]) => name.toLowerCase() === 'authorization');
  return typeof entry?.[1] === 'string' ? entry[1] : null;
}

export function readRequestAuthorization(input: RequestInfo | URL, init?: RequestInit): string | null {
  const request = input instanceof Request ? input : null;
  const value = getHeaderAuthorization(init?.headers ?? request?.headers);
  if (!value) return null;
  try {
    const { origin } = new URL(
      request?.url ?? String(input),
      globalThis.document?.baseURI ?? globalThis.location?.href,
    );
    return origin === KickApi.origin || origin === KickApi.webOrigin ? normalizeAuthorization(value) : null;
  } catch {
    return null;
  }
}

export function captureKickAuthorization(value: string | null): void {
  if (!value || value === authorization) return;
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

export function interceptKickAuthorization(): () => void {
  if (authorizationInterceptorInstalled) return (): void => undefined;
  authorizationInterceptorInstalled = true;

  const nativeFetch = window.fetch;
  let active = true;
  let requested = 0;
  let captured = 0;
  const wrappedFetch: typeof fetch = async function kickAuthorizationFetch(
    this: unknown,
    input,
    init,
  ): Promise<Response> {
    if (!active || (init?.headers instanceof Headers && featureRequestHeaders.has(init.headers))) {
      return nativeFetch.call(this, input, init);
    }
    const requestAuthorization = readRequestAuthorization(input, init);
    if (!requestAuthorization) return nativeFetch.call(this, input, init);
    const generation = ++requested;
    const response = await nativeFetch.call(this, input, init);
    if (active && response.ok && generation > captured) {
      captured = generation;
      captureKickAuthorization(requestAuthorization);
    }
    return response;
  };
  window.fetch = wrappedFetch;

  return (): void => {
    if (!active) return;
    active = false;
    authorizationInterceptorInstalled = false;
    authorization = null;
    if (window.fetch === wrappedFetch) window.fetch = nativeFetch;
  };
}

export function waitForKickAuthorization(
  timeoutMilliseconds = 3_000,
  signal?: AbortSignal | null,
): Promise<string | null> {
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

export interface KickRequestOptions extends FetchRequestOptions {
  auth?: boolean;
  authTimeoutMs?: number;
  xsrf?: boolean;
  webPlatform?: boolean;
}

export type KickJsonOptions = KickRequestOptions & FetchJsonOptions;

async function resolveKickOptions<Options extends KickRequestOptions>(options: Options): Promise<Options> {
  const effectiveSignal =
    options.timeoutMs !== undefined
      ? withTimeoutSignal(options.timeoutMs, options.signal)
      : (options.signal ?? undefined);

  const authHeader = options.auth
    ? await waitForKickAuthorization(options.authTimeoutMs ?? 3_000, effectiveSignal)
    : null;

  const baseHeaders: Record<string, string> = {};
  if (options.webPlatform !== false) baseHeaders['X-App-Platform'] = 'web';
  if (options.xsrf) baseHeaders['X-XSRF-TOKEN'] = getXsrfToken();
  if (authHeader) baseHeaders.Authorization = authHeader;

  const request = options.request ?? fetch;
  return {
    ...options,
    request: options.auth
      ? (input, init) => {
          effectiveSignal?.throwIfAborted();
          // HTTP builds fresh headers. A copied token must never supersede a native account switch.
          if (init?.headers instanceof Headers) featureRequestHeaders.add(init.headers);
          return request(input, init);
        }
      : options.request,
    credentials: options.credentials ?? 'include',
    headers: mergeHeaders(baseHeaders, options.headers),
    signal: effectiveSignal,
    timeoutMs: undefined,
    errorLabel: options.errorLabel ?? 'Kick API request failed',
  };
}

export async function kickRequest(url: string | URL, options: KickRequestOptions = {}): Promise<Response> {
  return fetchResponse(url, await resolveKickOptions(options));
}

export async function kickJson(url: string | URL, options: KickJsonOptions = {}): Promise<unknown> {
  return fetchJson(url, await resolveKickOptions(options));
}

export async function kickOptionalJson(url: string | URL, options: KickJsonOptions = {}): Promise<unknown> {
  try {
    return await kickJson(url, options);
  } catch (error: unknown) {
    if (options.signal?.aborted) throw error;
    return null;
  }
}
