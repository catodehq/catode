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
