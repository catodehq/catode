export function withBridgeAuthToken(
  url: string,
  token: string | undefined,
): string {
  if (token === undefined || token === '') {
    return url;
  }
  const parsed = new URL(url);
  parsed.searchParams.set(
    'token',
    token,
  );
  return parsed.toString();
}

/** A page the bridge serves has a URL relative to the bridge; any other URL is returned as it is. */
export function resolveContentUrl(
  url: string,
  bridgeUrl: string,
): string {
  if (URL.canParse(url)) {
    return url;
  }
  const base = new URL(bridgeUrl.replace(
    /^ws/,
    'http',
  ));
  if (!base.pathname.endsWith('/')) {
    base.pathname += '/';
  }
  return new URL(
    url,
    base,
  ).toString();
}
