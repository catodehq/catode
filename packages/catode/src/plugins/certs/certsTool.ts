import {
  stderr,
  stdout,
} from 'node:process';
import type {
  Arguments,
  Argv,
  Tool,
  ToolContext,
} from '@/cli';
import {
  resolveRestBaseUrl,
  restRequest,
} from '@/plugins/rest-api';

const URL_PATTERN = /^https?:\/\//i;

type ListedCert = {
  name: string;
  fingerprint: string;
  subject?: string;
};

const runAdd = async (
  argv: Arguments,
  ctx: ToolContext,
): Promise<void> => {
  const name = String(argv['name']);
  const source = String(argv['source']);
  const replace = Boolean(argv['replace']);

  const baseUrl = await resolveRestBaseUrl(ctx.argv);
  const isUrl = URL_PATTERN.test(source);
  const result = isUrl
    ? await restRequest(
        `${baseUrl}/certs/import`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name,
            url: source,
            replace,
          }),
        },
      )
    : await restRequest(
        `${baseUrl}/certs`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name,
            fingerprint: source,
          }),
        },
      );

  if (!result.ok) {
    stderr.write(`error: ${result.error}\n`);
    process.exitCode = 1;
    return;
  }
  stdout.write(`added ${name}\n`);
};

const runList = async (ctx: ToolContext): Promise<void> => {
  const baseUrl = await resolveRestBaseUrl(ctx.argv);
  const result = await restRequest(`${baseUrl}/certs`);
  if (!result.ok) {
    stderr.write(`error: ${result.error}\n`);
    process.exitCode = 1;
    return;
  }
  const entries = result.data as ListedCert[];
  if (entries.length === 0) {
    stdout.write('no certs registered\n');
    return;
  }
  for (const entry of entries) {
    const subject = entry.subject ? ` ${entry.subject}` : '';
    stdout.write(`${entry.name}  ${entry.fingerprint}${subject}\n`);
  }
};

const runRemove = async (
  argv: Arguments,
  ctx: ToolContext,
): Promise<void> => {
  const name = String(argv['name']);
  const baseUrl = await resolveRestBaseUrl(ctx.argv);
  const result = await restRequest(
    `${baseUrl}/certs/${encodeURIComponent(name)}`,
    { method: 'DELETE' },
  );
  if (!result.ok) {
    stderr.write(`error: ${result.error}\n`);
    process.exitCode = 1;
    return;
  }
  stdout.write(`removed ${name}\n`);
};

export const certsTool: Tool = {
  name: 'certs',
  description: 'Manage the trusted-certificate store (talks to a running gateway over the REST API)',
  builder: (
    yargs: Argv,
    ctx: ToolContext,
  ) => yargs
    .command(
      'add <name> <source>',
      'Add a trusted certificate. `source` is either an `sha256/<base64>` fingerprint or an https URL to fetch.',
      (sub) => sub
        .positional(
          'name',
          {
            type: 'string',
            describe: 'name to register the cert under',
            demandOption: true,
          },
        )
        .positional(
          'source',
          {
            type: 'string',
            describe: 'fingerprint (sha256/<base64>) or https URL to fetch from',
            demandOption: true,
          },
        )
        .option(
          'replace',
          {
            type: 'boolean',
            default: false,
            describe: 'overwrite an existing entry (URL form only)',
          },
        ),
      (argv) => runAdd(
        argv,
        ctx,
      ),
    )
    .command(
      'list',
      'List trusted certificates',
      (sub) => sub,
      () => runList(ctx),
    )
    .command(
      'remove <name>',
      'Remove a trusted certificate',
      (sub) => sub.positional(
        'name',
        {
          type: 'string',
          describe: 'cert name to remove',
          demandOption: true,
        },
      ),
      (argv) => runRemove(
        argv,
        ctx,
      ),
    )
    .demandCommand(
      1,
      'Specify a sub-command: add, list, or remove.',
    )
    .strictCommands(),
};
