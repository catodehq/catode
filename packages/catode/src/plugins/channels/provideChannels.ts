import { isDeepStrictEqual } from 'node:util';
import { contentPath } from '@/core/content';
import type { PluginContext } from '@/core/plugin';
import { describeIssues } from '@/core/utils';
import { z } from '@/core/zod';
import { channelDefinitionSchema } from './schemas';
import type {
  ChannelDefinition,
  ChannelProvidersState,
  ChannelsState,
} from './types';

const PLACEHOLDER_ORIGIN = 'http://bridge.invalid';

/** A relative URL becomes one relative to the bridge; `undefined` when it leaves the plugin's own content. */
function resolveUrl(
  url: string,
  plugin: string,
): string | undefined {
  if (URL.canParse(url)) {
    return url;
  }
  const root = `${PLACEHOLDER_ORIGIN}/${contentPath(plugin)}`;
  if (!URL.canParse(
    url,
    root,
  )) {
    return undefined;
  }
  const { href } = new URL(
    url,
    root,
  );
  return href.startsWith(root) ? href.slice(PLACEHOLDER_ORIGIN.length + 1) : undefined;
}

const definitionsSchemaFor = (plugin: string) => z.array(channelDefinitionSchema.extend({
  url: z.string().transform((
    url,
    ctx,
  ) => {
    const resolved = resolveUrl(
      url,
      plugin,
    );
    if (resolved === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `'${url}' is neither a full URL nor a path relative to the plugin's own content, like 'menu.html'`,
      });
      return z.NEVER;
    }
    return resolved;
  }),
})).superRefine((
  definitions,
  ctx,
) => {
  const seen = new Set<string>();
  for (const [
    index,
    { name },
  ] of definitions.entries()) {
    if (seen.has(name)) {
      ctx.addIssue({
        code: 'custom',
        path: [
          index,
          'name',
        ],
        message: `Duplicate channel name '${name}'`,
      });
    }
    seen.add(name);
  }
});

export type ProvideChannelsOptions = {
  /** `false` provides under bare names. Only one plugin can do that. */
  prefix?: boolean;
};

/**
 * Makes `channels` displayable as `<plugin name>:<channel name>`. The list is the
 * plugin's complete set: each call replaces what the plugin provided before.
 */
export function provideChannels(
  context: PluginContext,
  channels: readonly ChannelDefinition[],
  { prefix = true }: ProvideChannelsOptions = {},
): void {
  const provider = context.pluginName;
  if (!prefix) {
    assertBareNamesAvailable(context);
  }

  const result = definitionsSchemaFor(provider).safeParse(channels);
  if (!result.success) {
    throw context.createError({
      name: 'ProvidedChannelsInvalidError',
      message: `Plugin '${provider}' provides invalid channels: ${describeIssues(result.error)}`,
      cause: result.error,
    });
  }

  const provided: ChannelsState = Object.fromEntries(result.data.map((definition) => {
    const name = prefix ? `${provider}:${definition.name}` : definition.name;
    return [
      name,
      {
        ...definition,
        name,
        provider,
      },
    ];
  }));

  if (isAlreadyProvided(
    context,
    provided,
    prefix,
  )) {
    return;
  }
  context.bus.emit(
    'channels:provided',
    {
      provider,
      prefix,
      channels: provided,
    },
  );
}

function providers(context: PluginContext): ChannelProvidersState {
  return context.store.slice<ChannelProvidersState>('channel-providers').get();
}

function assertBareNamesAvailable(context: PluginContext): void {
  const holder = Object.entries(providers(context))
    .find(([
      name,
      { prefix },
    ]) => !prefix && name !== context.pluginName)?.[0];
  if (holder !== undefined) {
    throw context.createError({
      name: 'BareChannelNamesTakenError',
      message: `Plugin '${context.pluginName}' cannot provide channels without a prefix: `
        + `'${holder}' already does. Disable one of them.`,
      metadata: { holder },
    });
  }
}

function isAlreadyProvided(
  context: PluginContext,
  provided: ChannelsState,
  prefix: boolean,
): boolean {
  if (providers(context)[context.pluginName]?.prefix !== prefix) {
    return false;
  }
  const current = Object.entries(context.store.slice<ChannelsState>('channels').get())
    .filter(([
      , { provider },
    ]) => provider === context.pluginName);
  return isDeepStrictEqual(
    Object.fromEntries(current),
    provided,
  );
}
