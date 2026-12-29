import { readdirSync, readFileSync } from 'node:fs';
import semver from 'semver';

const HOST = '@catode/catode';
const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;

const read = (path) => ({
  path,
  ...JSON.parse(readFileSync(path, 'utf8')),
});

const root = read('package.json');
const workspaces = readdirSync('packages').map((dir) => read(`packages/${dir}/package.json`));
const tag = process.argv[2] || undefined;
const problems = [];

if (!RELEASE_VERSION.test(root.version)) {
  problems.push(`${root.path}: ${root.version} is not a plain x.y.z version`);
}

for (const manifest of workspaces) {
  if (manifest.version !== root.version) {
    problems.push(`${manifest.path}: version ${manifest.version}, expected ${root.version}`);
  }
  const hostRange = manifest.peerDependencies?.[HOST];
  if (hostRange && !semver.satisfies(root.version, hostRange)) {
    problems.push(`${manifest.path}: peer range ${hostRange} excludes ${HOST} ${root.version}`);
  }
}

if (tag !== undefined && tag !== `v${root.version}`) {
  problems.push(`tag ${tag} does not match version ${root.version} (expected v${root.version})`);
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`release check passed for ${root.version}`);
}
