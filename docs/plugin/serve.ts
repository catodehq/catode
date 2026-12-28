import { createReadStream } from 'node:fs';
import type {
  RequestListener,
  ServerResponse,
} from 'node:http';
import { join } from 'node:path';
import sirv from 'sirv';

/** The site has only relative links, which need the slash at the end of a page's address. */
const isPageWithoutSlash = (path: string): boolean => !path.endsWith('/') && !/\.[a-z0-9]+$/iu.test(path);

/** Serves the built site in `directory`, read once at the start. */
export function serveSite(directory: string): RequestListener {
  const serveFile = sirv(directory);
  const notFound = (response: ServerResponse): void => {
    response.writeHead(
      404,
      { 'content-type': 'text/html; charset=utf-8' },
    );
    createReadStream(join(
      directory,
      '404.html',
    )).pipe(response);
  };
  return (
    request,
    response,
  ) => {
    const {
      pathname,
      search,
    } = new URL(`http://localhost${request.url ?? '/'}`);
    // `//host/` would be the address of another host.
    if (isPageWithoutSlash(pathname) && !pathname.startsWith('//')) {
      response.writeHead(
        301,
        { location: `${pathname}/${search}` },
      );
      response.end();
      return;
    }
    serveFile(
      request,
      response,
      () => {
        notFound(response);
      },
    );
  };
}
