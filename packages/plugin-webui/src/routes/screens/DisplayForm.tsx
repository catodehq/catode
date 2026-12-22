import {
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { describeError } from '@/api/client';
import type {
  Channel,
  ScreenChannelBody,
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
import { Select } from '@/components/ui/Select';
import {
  mappingToYaml,
  parseMapping,
} from '@/lib/yaml';

export type DisplayFormValues = {
  screen: string;
  body: ScreenChannelBody;
};

type Props = {
  mode: 'display' | 'flash';
  channels: Channel[];
  initialScreen?: string;
  screenDisabled?: boolean;
  initialChannel?: string | undefined;
  initialEnv?: Record<string, unknown> | undefined;
  onSubmit: (values: DisplayFormValues) => Promise<void>;
};

export function DisplayForm(props: Props): JSX.Element {
  const [
    screen,
    setScreen,
  ] = createSignal(props.initialScreen ?? '');
  const [
    channel,
    setChannel,
  ] = createSignal(props.initialChannel ?? '');
  const [
    envText,
    setEnvText,
  ] = createSignal(mappingToYaml(props.initialEnv));
  const [
    delayKind,
    setDelayKind,
  ] = createSignal<'duration' | 'until'>('duration');
  const [
    delay,
    setDelay,
  ] = createSignal('');
  const [
    error,
    setError,
  ] = createSignal<string | null>(null);
  const [
    busy,
    setBusy,
  ] = createSignal(false);

  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    setError(null);
    if (channel() === '') {
      setError('Pick a channel');
      return;
    }
    const env = parseMapping(
      envText(),
      'Env',
    );
    if (!env.ok) {
      setError(env.error);
      return;
    }
    const base = {
      channel: channel(),
      ...(env.value !== undefined ? { env: env.value } : {}),
    };
    let body: ScreenChannelBody = base;
    if (props.mode === 'flash') {
      const value = delay().trim();
      if (value === '') {
        setError(delayKind() === 'duration' ? 'Duration is required (e.g. "90s", "1h 30min")' : 'Until is required (e.g. "16:00", "midnight")');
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
        screen: screen().trim(),
        body,
      });
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form onSubmit={submit}>
      <Field
        label="Screen"
        placeholder="main"
        value={screen()}
        disabled={props.screenDisabled ?? false}
        onInput={(e) => setScreen(e.currentTarget.value)}
      />
      <Select
        label="Channel"
        value={channel()}
        placeholder="— pick a channel —"
        options={props.channels.map((c) => ({ value: c.name }))}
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
            onInput={(e) => setDelay(e.currentTarget.value)}
          />
        </Fields>
      </Show>
      <CodeField
        label="Env override (YAML)"
        lang="yaml"
        value={envText()}
        onChange={setEnvText}
      />
      <Show when={error()}>
        <Card tone="danger">{error()}</Card>
      </Show>
      <Row>
        <Button
          renderAs="button"
          type="submit"
          layout="primary"
          label={props.mode === 'flash' ? 'Flash' : 'Display'}
          msIcon={props.mode === 'flash' ? 'bolt' : 'play_arrow'}
          status={busy() ? 'processing' : undefined}
          isDisabled={busy()}
        />
      </Row>
    </Form>
  );
}
