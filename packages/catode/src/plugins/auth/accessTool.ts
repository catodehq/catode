import {
  createHash,
  randomBytes,
} from 'node:crypto';
import { hostname } from 'node:os';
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
  API_PREFIX,
  authHeaders,
  resolveRestBaseUrl,
  restRequest,
} from '@/plugins/rest-api';

type ListedClient = {
  id: string;
  name: string;
  status: string;
  requestedRole: string;
  role?: string;
};

const resolveBaseUrl = async (
  argv: Arguments,
  ctx: ToolContext,
): Promise<string> => {
  const url = argv['url'];
  if (typeof url === 'string' && url.length > 0) {
    return `${url.replace(
      /\/+$/,
      '',
    )}${API_PREFIX}`;
  }
  return resolveRestBaseUrl(ctx.argv);
};

const resolveToken = (argv: Arguments): string | undefined => {
  const token = argv['token'];
  return typeof token === 'string' ? token : process.env['CATODE_TOKEN'];
};

const runRequest = async (
  argv: Arguments,
  ctx: ToolContext,
): Promise<void> => {
  const name = String(argv['name']);
  const role = argv['role'];
  const secret = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(secret)
    .digest('hex');

  const baseUrl = await resolveBaseUrl(
    argv,
    ctx,
  );
  const result = await restRequest(
    `${baseUrl}/auth/access/request`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name,
        tokenHash,
        ...(typeof role === 'string' ? { requestedRole: role } : {}),
        metadata: { hostname: hostname() },
      }),
    },
  );
  if (!result.ok) {
    stderr.write(`error: ${result.error}\n`);
    process.exitCode = 1;
    return;
  }
  const data = result.data as { id: string };
  stdout.write(`pairing request submitted (id ${data.id})\n`);
  stdout.write(`token — store it now, it is shown only once:\n  ${secret}\n`);

  if (!argv['approve']) {
    stdout.write(`an admin must approve it:  catode access approve ${data.id}\n`);
    return;
  }

  const approval = await restRequest(
    `${baseUrl}/auth/access/${data.id}/approve`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...authHeaders(resolveToken(argv)),
      },
      body: JSON.stringify({}),
    },
  );
  if (approval.ok) {
    stdout.write(`approved (${typeof role === 'string' ? role : 'viewer'}) — ready to use\n`);
    return;
  }
  stderr.write(`requested, but auto-approval failed: ${approval.error}\n`);
  stderr.write(`approve it manually (as admin):  catode access approve ${data.id}\n`);
  process.exitCode = 1;
};

const runList = async (
  argv: Arguments,
  ctx: ToolContext,
): Promise<void> => {
  const baseUrl = await resolveBaseUrl(
    argv,
    ctx,
  );
  const result = await restRequest(
    `${baseUrl}/auth/access`,
    { headers: authHeaders(resolveToken(argv)) },
  );
  if (!result.ok) {
    stderr.write(`error: ${result.error}\n`);
    process.exitCode = 1;
    return;
  }
  const access = result.data as ListedClient[];
  if (argv['json']) {
    stdout.write(`${JSON.stringify(
      access,
      null,
      2,
    )}\n`);
    return;
  }
  if (access.length === 0) {
    stdout.write('no access\n');
    return;
  }
  for (const client of access) {
    const granted = client.role ? ` -> ${client.role}` : '';
    stdout.write(`${client.id}  ${client.status}  ${client.name}  (requested ${client.requestedRole}${granted})\n`);
  }
};

const runAction = async (
  action: 'approve' | 'reject' | 'revoke',
  argv: Arguments,
  ctx: ToolContext,
): Promise<void> => {
  const id = String(argv['id']);
  const role = argv['role'];
  const baseUrl = await resolveBaseUrl(
    argv,
    ctx,
  );
  const result = await restRequest(
    `${baseUrl}/auth/access/${encodeURIComponent(id)}/${action}`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...authHeaders(resolveToken(argv)),
      },
      body: JSON.stringify(action === 'approve' && typeof role === 'string' ? { role } : {}),
    },
  );
  if (!result.ok) {
    stderr.write(`error: ${result.error}\n`);
    process.exitCode = 1;
    return;
  }
  stdout.write(`${action}d ${id}\n`);
};

export const accessTool: Tool = {
  name: 'access',
  description: 'Request, list, and approve access to the REST API (talks to a running gateway over the REST API)',
  builder: (
    yargs: Argv,
    ctx: ToolContext,
  ) => yargs
    .option(
      'url',
      {
        type: 'string',
        describe: 'gateway origin to target (e.g. http://host:5040); defaults to the local config',
      },
    )
    .option(
      'token',
      {
        type: 'string',
        describe: 'admin bearer token, or set CATODE_TOKEN; unneeded for local/loopback admin',
      },
    )
    .command(
      'request',
      'Generate a token and submit a pairing request (the only verb that needs no admin). Add --approve to also approve it in one step (needs admin/loopback) — handy for testing.',
      (sub) => sub
        .option(
          'name',
          {
            type: 'string',
            demandOption: true,
            describe: 'a human label for this client',
          },
        )
        .option(
          'role',
          {
            type: 'string',
            choices: [
              'viewer',
              'operator',
              'admin',
            ],
            describe: 'role to request (admin decides the granted role; default viewer)',
          },
        )
        .option(
          'approve',
          {
            type: 'boolean',
            default: false,
            describe: 'also approve immediately (needs admin/loopback) — yields a usable token in one step, for testing',
          },
        ),
      (argv) => runRequest(
        argv,
        ctx,
      ),
    )
    .command(
      'list',
      'List access (pending + approved + revoked)',
      (sub) => sub.option(
        'json',
        {
          type: 'boolean',
          default: false,
          describe: 'machine-readable output',
        },
      ),
      (argv) => runList(
        argv,
        ctx,
      ),
    )
    .command(
      'approve <id>',
      'Approve a pending client, optionally overriding the requested role',
      (sub) => sub
        .positional(
          'id',
          {
            type: 'string',
            demandOption: true,
            describe: 'client id from `access list`',
          },
        )
        .option(
          'role',
          {
            type: 'string',
            choices: [
              'viewer',
              'operator',
              'admin',
            ],
            describe: 'grant this role instead of the requested one',
          },
        ),
      (argv) => runAction(
        'approve',
        argv,
        ctx,
      ),
    )
    .command(
      'reject <id>',
      'Reject (delete) a pending client pairing request',
      (sub) => sub.positional(
        'id',
        {
          type: 'string',
          demandOption: true,
          describe: 'client id from `access list`',
        },
      ),
      (argv) => runAction(
        'reject',
        argv,
        ctx,
      ),
    )
    .command(
      'revoke <id>',
      'Revoke an approved client (its token stops working)',
      (sub) => sub.positional(
        'id',
        {
          type: 'string',
          demandOption: true,
          describe: 'client id from `access list`',
        },
      ),
      (argv) => runAction(
        'revoke',
        argv,
        ctx,
      ),
    )
    .demandCommand(
      1,
      'Specify a sub-command: request, list, approve, reject, or revoke.',
    )
    .strictCommands(),
};
