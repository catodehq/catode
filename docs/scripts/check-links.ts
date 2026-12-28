/** Fails when a link of the built site leads to a page or a heading that does not exist. */
import {
  existsSync,
  globSync,
  readFileSync,
  statSync,
} from 'node:fs';
import {
  join,
  resolve,
} from 'node:path';

const [
  directory,
  base,
] = process.argv.slice(2);
if (directory === undefined || base === undefined) {
  throw new Error('usage: check-links <built site> <base path>');
}

const root = resolve(directory);
const ORIGIN = 'http://site.invalid';

const fileFor = (path: string): string => {
  const file = join(
    root,
    path,
  );
  return existsSync(file) && statSync(file).isDirectory()
    ? join(
        file,
        'index.html',
      )
    : file;
};

const attributeValues = (
  html: string,
  attribute: string,
): string[] => [
  ...html.matchAll(new RegExp(
    `\\s${attribute}="([^"]*)"`,
    'gu',
  )),
].map((match) => match[1]!.replaceAll(
  '&amp;',
  '&',
));

const problems: string[] = [];
let checked = 0;
for (const page of globSync(
  '**/*.html',
  { cwd: root },
)) {
  // Served for any address that does not exist, so its own address means nothing.
  if (page === '404.html') {
    continue;
  }
  const address = `${ORIGIN}${base}${page.replace(
    /index\.html$/u,
    '',
  )}`;
  const html = readFileSync(
    join(
      root,
      page,
    ),
    'utf8',
  );
  for (const link of [
    ...attributeValues(
      html,
      'href',
    ),
    ...attributeValues(
      html,
      'src',
    ),
  ]) {
    const target = new URL(
      link,
      address,
    );
    if (target.origin !== ORIGIN) {
      continue;
    }
    checked += 1;
    const path = decodeURIComponent(target.pathname);
    const file = path.startsWith(base) ? fileFor(path.slice(base.length)) : undefined;
    if (file === undefined || !existsSync(file)) {
      problems.push(`${page}: ${link} does not exist`);
      continue;
    }
    const id = decodeURIComponent(target.hash.slice(1));
    if (id !== '' && file.endsWith('.html') && !attributeValues(
      readFileSync(
        file,
        'utf8',
      ),
      'id',
    ).includes(id)) {
      problems.push(`${page}: ${link} has no element with that id`);
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`${String(checked)} links lead somewhere`);
}
