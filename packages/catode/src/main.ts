#!/usr/bin/env node
import { hideBin } from 'yargs/helpers';
import { runCli } from '@/cli';
import { loadInstalledPlugins } from '@/core/installedPlugins';
import { defaultPlugins } from '@/defaultPlugins';
import { resourceCliTools } from '@/plugins/rest-api';

async function main(): Promise<void> {
  const argv = hideBin(process.argv);

  // `catode plugins …` must keep working when an installed plugin is the problem.
  const managingPlugins = argv[0] === 'plugins';
  const installed = managingPlugins
    ? {
        plugins: [],
        failures: [],
      }
    : await loadInstalledPlugins({
        argv,
        bundled: defaultPlugins,
      });
  for (const failure of installed.failures) {
    console.error(`catode: installed plugin ${failure.packageName} was not loaded: ${failure.error}`);
  }

  const plugins = [
    ...defaultPlugins,
    ...installed.plugins,
  ];
  await runCli({
    argv,
    plugins,
    tools: resourceCliTools(plugins),
  });
}

void main().catch((error: unknown) => {
  console.error(
    'catode failed to start',
    error,
  );
  process.exit(1);
});
