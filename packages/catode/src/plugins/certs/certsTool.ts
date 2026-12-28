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
import { gatewayClient } from '@/plugins/rest-api';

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

  const gateway = await gatewayClient(ctx.argv);
  const isUrl = URL_PATTERN.test(source);
  const result = isUrl
    ? await gateway.request(
        '/certs/import',
        {
          method: 'POST',
          body: {
            name,
            url: source,
            replace,
          },
        },
      )
    : await gateway.request(
        '/certs',
        {
          method: 'POST',
          body: {
            name,
            fingerprint: source,
          },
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
  const gateway = await gatewayClient(ctx.argv);
  const result = await gateway.request('/certs');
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
  const gateway = await gatewayClient(ctx.argv);
  const result = await gateway.request(
    `/certs/${encodeURIComponent(name)}`,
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
  description: 'Manage trusted certificates. Requires a running gateway.',
  builder: (
    yargs: Argv,
    ctx: ToolContext,
  ) => yargs
    .command(
      'add <name> <source>',
      'Add a trusted certificate by its fingerprint or from an HTTPS URL',
      (sub) => sub
        .positional(
          'name',
          {
            type: 'string',
            describe: 'Name of the certificate',
            demandOption: true,
          },
        )
        .positional(
          'source',
          {
            type: 'string',
            describe: 'Fingerprint (sha256/<base64>) or HTTPS URL',
            demandOption: true,
          },
        )
        .option(
          'replace',
          {
            type: 'boolean',
            default: false,
            describe: 'Replace an existing certificate with the same name. Only works with a URL.',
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
          describe: 'Name of the certificate',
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
