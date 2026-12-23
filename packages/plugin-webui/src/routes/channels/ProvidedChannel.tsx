import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import type { Channel } from '@/api/types';
import { Badge } from '@/components/ui/Badge';
import { CodeField } from '@/components/ui/CodeField';
import {
  Actions,
  Stack,
} from '@/components/ui/flow';
import {
  Mono,
  Muted,
} from '@/components/ui/text';
import { mappingToYaml } from '@/lib/yaml';

export function ProvidedChannel(props: { channel: Channel }): JSX.Element {
  return (
    <Stack>
      <Muted>
        {`Provided by the ${props.channel.provider} plugin. It can be displayed like any other channel, but only the plugin can change it.`}
      </Muted>
      <Show when={props.channel.description}>
        <p>{props.channel.description}</p>
      </Show>
      <Mono>{props.channel.url}</Mono>
      <Show when={props.channel.privileged || props.channel.interactive}>
        <Actions>
          <Show when={props.channel.privileged}>
            <Badge>Privileged</Badge>
          </Show>
          <Show when={props.channel.interactive}>
            <Badge>Interactive</Badge>
          </Show>
        </Actions>
      </Show>
      <Show when={props.channel.env}>
        {(env) => (
          <CodeField
            label="Env (YAML)"
            lang="yaml"
            value={mappingToYaml(env())}
            readOnly
          />
        )}
      </Show>
      <Show when={props.channel.script}>
        {(script) => (
          <CodeField
            label="Script (JavaScript)"
            lang="js"
            value={script()}
            readOnly
          />
        )}
      </Show>
      <Show when={props.channel.css}>
        {(css) => (
          <CodeField
            label="CSS"
            lang="css"
            value={css()}
            readOnly
          />
        )}
      </Show>
    </Stack>
  );
}
