// Self-contained because the player worker also serializes this helper.
export function replaceResponseBody(response: Response, body: string, contentType: string): Response {
  const headers = new Headers(response.headers);
  for (const name of ['content-length', 'content-encoding', 'etag', 'content-md5']) headers.delete(name);
  headers.set('content-type', contentType);
  const preserveMetadata = (replacement: Response): Response => {
    const clone = replacement.clone.bind(replacement);
    Object.defineProperties(replacement, {
      url: { value: response.url },
      redirected: { value: response.redirected },
      type: { value: response.type },
      clone: { value: (): Response => preserveMetadata(clone()) },
    });
    return replacement;
  };
  return preserveMetadata(new Response(body, { status: response.status, statusText: response.statusText, headers }));
}
