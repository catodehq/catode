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
import type { GatewayClient } from '@/plugins/rest-api';
import { gatewayClient } from '@/plugins/rest-api';

type ListedClient = {
  id: string;
  name: string;
  status: string;
  requestedRole: string;
  role?: string;
};

const gatewayFor = (
  argv: Arguments,
  ctx: ToolContext,
): Promise<GatewayClient> => {
  const url = argv['url'];
  const token = argv['token'];
  return gatewayClient(
    ctx.argv,
    {
      ...(typeof url === 'string' ? { url } : {}),
      ...(typeof token === 'string' ? { token } : {}),
    },
  );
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

  const gateway = await gatewayFor(
    argv,
    ctx,
  );
  const result = await gateway.request(
    '/auth/access/request',
    {
      method: 'POST',
      body: {
        name,
        tokenHash,
        ...(typeof role === 'string' ? { requestedRole: role } : {}),
        metadata: { hostname: hostname() },
      },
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

  const approval = await gateway.request(
    `/auth/access/${data.id}/approve`,
    {
      method: 'POST',
      body: {},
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
  const gateway = await gatewayFor(
    argv,
    ctx,
  );
  const result = await gateway.request('/auth/access');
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
  const gateway = await gatewayFor(
    argv,
    ctx,
  );
  const result = await gateway.request(
    `/auth/access/${encodeURIComponent(id)}/${action}`,
    {
      method: 'POST',
      body: action === 'approve' && typeof role === 'string' ? { role } : {},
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
  description: 'Manage access to the gateway. Requires a running gateway.',
  builder: (
    yargs: Argv,
    ctx: ToolContext,
  ) => yargs
    .option(
      'url',
      {
        type: 'string',
        describe: 'URL of the gateway, for example http://192.168.1.20:5040 (default: from the local configuration)',
      },
    )
    .option(
      'token',
      {
        type: 'string',
        describe: 'Admin access token. Can also be set in CATODE_TOKEN. Not required on the gateway computer.',
      },
    )
    .command(
      'request',
      'Create a token and request access. Doesn\'t require admin access, unless --approve is set.',
      (sub) => sub
        .option(
          'name',
          {
            type: 'string',
            demandOption: true,
            describe: 'Name of the client',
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
            describe: 'Role to request (default: viewer). An admin can grant a different role.',
          },
        )
        .option(
          'approve',
          {
            type: 'boolean',
            default: false,
            describe: 'Approve the request immediately. Requires admin access.',
          },
        ),
      (argv) => runRequest(
        argv,
        ctx,
      ),
    )
    .command(
      'list',
      'List all clients and access requests',
      (sub) => sub.option(
        'json',
        {
          type: 'boolean',
          default: false,
          describe: 'Output JSON',
        },
      ),
      (argv) => runList(
        argv,
        ctx,
      ),
    )
    .command(
      'approve <id>',
      'Approve an access request. Set `role` to grant a different role than the requested one.',
      (sub) => sub
        .positional(
          'id',
          {
            type: 'string',
            demandOption: true,
            describe: 'Client ID from `access list`',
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
            describe: 'Grant this role instead of the requested one',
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
      'Reject and delete an access request',
      (sub) => sub.positional(
        'id',
        {
          type: 'string',
          demandOption: true,
          describe: 'Client ID from `access list`',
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
      'Revoke the access of a client. Its token becomes invalid.',
      (sub) => sub.positional(
        'id',
        {
          type: 'string',
          demandOption: true,
          describe: 'Client ID from `access list`',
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
