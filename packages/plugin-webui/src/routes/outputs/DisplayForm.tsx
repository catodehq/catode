import {
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import type {
  Channel,
  OutputChannelBody,
} from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CodeField } from '@/components/ui/CodeField';
import { Field } from '@/components/ui/Field';
import {
  Fields,
  Form,
  Row,
} from '@/components/ui/flow';
import { Picker } from '@/components/ui/Picker';
import { Select } from '@/components/ui/Select';
import { channelOptions } from '@/lib/channels';
import { createFormErrors } from '@/lib/createFormErrors';
import {
  mappingToYaml,
  parseMapping,
} from '@/lib/yaml';

export type DisplayFormValues = {
  output: string;
  body: OutputChannelBody;
};

type Props = {
  mode: 'display' | 'flash';
  channels: Channel[];
  fixedOutput?: string;
  outputError?: (name: string) => string | null;
  initialChannel?: string | undefined;
  initialVariables?: Record<string, unknown> | undefined;
  onSubmit: (values: DisplayFormValues) => Promise<void>;
};

export function DisplayForm(props: Props): JSX.Element {
  const [
    output,
    setOutput,
  ] = createSignal(props.fixedOutput ?? '');
  const [
    channel,
    setChannel,
  ] = createSignal(props.initialChannel ?? '');
  const [
    variablesText,
    setVariablesText,
  ] = createSignal(mappingToYaml(props.initialVariables));
  const [
    delayKind,
    setDelayKind,
  ] = createSignal<'duration' | 'until'>('duration');
  const [
    delay,
    setDelay,
  ] = createSignal('');
  const errors = createFormErrors({
    fields: [
      'channel',
      'variables',
    ],
    paths: {
      'params.name': 'output',
      'body.duration': 'delay',
      'body.until': 'delay',
    },
    codes: {
      channel_not_found: 'channel',
      invalid_duration: 'delay',
      invalid_until: 'delay',
      until_in_past: 'delay',
    },
  });
  const [
    busy,
    setBusy,
  ] = createSignal(false);

  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    errors.clear();
    const outputError = props.outputError?.(output().trim()) ?? null;
    if (outputError !== null) {
      errors.set(
        'output',
        outputError,
      );
      return;
    }
    if (channel() === '') {
      errors.set(
        'channel',
        'Pick a channel',
      );
      return;
    }
    const variables = parseMapping(
      variablesText(),
      'Variables',
    );
    if (!variables.ok) {
      errors.set(
        'variables',
        variables.error,
      );
      return;
    }
    const base = {
      channel: channel(),
      ...(variables.value !== undefined ? { variables: variables.value } : {}),
    };
    let body: OutputChannelBody = base;
    if (props.mode === 'flash') {
      const value = delay().trim();
      if (value === '') {
        errors.set(
          'delay',
          delayKind() === 'duration' ? 'Duration is required (e.g. "90s", "1h 30min")' : 'Until is required (e.g. "16:00", "midnight")',
        );
        return;
      }
      body = delayKind() === 'duration'
        ? {
            ...base,
            duration: value,
          }
        : {
            ...base,
            until: value,
          };
    }
    setBusy(true);
    try {
      await props.onSubmit({
        output: output().trim(),
        body,
      });
    } catch (err) {
      errors.fail(err);
    } finally {
      setBusy(false);
    }
  };

  const submitLabel = (): string => {
    const verb = props.mode === 'flash' ? 'Flash' : 'Display';
    return props.fixedOutput === undefined ? verb : `${verb} on ${props.fixedOutput}`;
  };

  return (
    <Form onSubmit={submit}>
      <Show when={props.fixedOutput === undefined}>
        <Field
          label="Output name"
          placeholder="main"
          value={output()}
          error={errors.of('output')}
          onInput={(e) => setOutput(e.currentTarget.value)}
        />
      </Show>
      <Picker
        label="Channel"
        value={channel()}
        error={errors.of('channel')}
        placeholder="— pick a channel —"
        options={channelOptions(
          props.channels,
          props.initialChannel,
        )}
        onChange={setChannel}
      />
      <Show when={props.mode === 'flash'}>
        <Fields>
          <Select
            label="Clear after"
            value={delayKind()}
            options={[
              {
                value: 'duration',
                label: 'a duration',
              },
              {
                value: 'until',
                label: 'a point in time',
              },
            ]}
            onChange={(value) => setDelayKind(value === 'until' ? 'until' : 'duration')}
          />
          <Field
            label={delayKind() === 'duration' ? 'Duration' : 'Until'}
            placeholder={delayKind() === 'duration' ? '90s, 1h 30min' : '16:00, midnight, tomorrow 9am'}
            value={delay()}
            error={errors.of('delay')}
            onInput={(e) => setDelay(e.currentTarget.value)}
          />
        </Fields>
      </Show>
      <CodeField
        label="Override variables (YAML)"
        lang="yaml"
        value={variablesText()}
        help="Only what should differ from the channel. Empty uses the channel's variables as they are."
        error={errors.of('variables')}
        onChange={setVariablesText}
      />
      <Show when={errors.form()}>
        <Card tone="danger">{errors.form()}</Card>
      </Show>
      <Row>
        <Button
          renderAs="button"
          type="submit"
          layout="primary"
          label={submitLabel()}
          msIcon={props.mode === 'flash' ? 'bolt' : 'play_arrow'}
          status={busy() ? 'processing' : undefined}
          isDisabled={busy()}
        />
      </Row>
    </Form>
  );
}
