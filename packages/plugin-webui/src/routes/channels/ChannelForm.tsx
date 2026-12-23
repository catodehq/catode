import {
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import type { Channel } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { CodeField } from '@/components/ui/CodeField';
import { Field } from '@/components/ui/Field';
import {
  Form,
  Row,
} from '@/components/ui/flow';
import { createFormErrors } from '@/lib/createFormErrors';
import {
  mappingToYaml,
  parseMapping,
} from '@/lib/yaml';

export type ChannelFormValues = {
  name: string;
  url: string;
  privileged: boolean;
  interactive: boolean;
  description?: string;
  script?: string;
  css?: string;
  env?: Record<string, unknown>;
};

type Props = {
  initial?: Partial<Channel>;
  nameDisabled?: boolean;
  submitLabel: string;
  onSubmit: (values: ChannelFormValues) => Promise<void>;
};

export function ChannelForm(props: Props): JSX.Element {
  const [
    name,
    setName,
  ] = createSignal(props.initial?.name ?? '');
  const [
    url,
    setUrl,
  ] = createSignal(props.initial?.url ?? '');
  const [
    description,
    setDescription,
  ] = createSignal(props.initial?.description ?? '');
  const [
    script,
    setScript,
  ] = createSignal(props.initial?.script ?? '');
  const [
    css,
    setCss,
  ] = createSignal(props.initial?.css ?? '');
  const [
    envText,
    setEnvText,
  ] = createSignal(mappingToYaml(props.initial?.env));
  const [
    privileged,
    setPrivileged,
  ] = createSignal(props.initial?.privileged ?? false);
  const [
    interactive,
    setInteractive,
  ] = createSignal(props.initial?.interactive ?? false);
  const errors = createFormErrors({
    fields: [
      'name',
      'url',
      'description',
      'script',
      'css',
      'env',
    ],
    codes: { channel_already_exists: 'name' },
  });
  const [
    busy,
    setBusy,
  ] = createSignal(false);

  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    errors.clear();

    const env = parseMapping(
      envText(),
      'Env',
    );
    if (!env.ok) {
      errors.set(
        'env',
        env.error,
      );
      return;
    }

    const desc = description().trim();
    const scriptValue = script();
    const cssValue = css();
    const values: ChannelFormValues = {
      name: name().trim(),
      url: url().trim(),
      privileged: privileged(),
      interactive: interactive(),
      ...(desc !== '' ? { description: desc } : {}),
      ...(scriptValue.trim() !== '' ? { script: scriptValue } : {}),
      ...(cssValue.trim() !== '' ? { css: cssValue } : {}),
      ...(env.value !== undefined ? { env: env.value } : {}),
    };

    setBusy(true);
    try {
      await props.onSubmit(values);
    } catch (err) {
      errors.fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form onSubmit={submit}>
      <Field
        label="Name"
        placeholder="weather"
        value={name()}
        disabled={props.nameDisabled ?? false}
        error={errors.of('name')}
        onInput={(e) => setName(e.currentTarget.value)}
      />
      <Field
        label="URL"
        type="url"
        placeholder="https://example.com"
        value={url()}
        error={errors.of('url')}
        onInput={(e) => setUrl(e.currentTarget.value)}
      />
      <Field
        label="Description"
        placeholder="optional"
        value={description()}
        error={errors.of('description')}
        onInput={(e) => setDescription(e.currentTarget.value)}
      />
      <Checkbox
        label="Privileged"
        checked={privileged()}
        onChange={setPrivileged}
      />
      <Checkbox
        label="Interactive"
        checked={interactive()}
        onChange={setInteractive}
      />
      <CodeField
        label="Script (JavaScript)"
        lang="js"
        value={script()}
        error={errors.of('script')}
        onChange={setScript}
      />
      <CodeField
        label="CSS"
        lang="css"
        value={css()}
        error={errors.of('css')}
        onChange={setCss}
      />
      <CodeField
        label="Env (YAML)"
        lang="yaml"
        value={envText()}
        error={errors.of('env')}
        onChange={setEnvText}
      />
      <Show when={errors.form()}>
        <Card tone="danger">{errors.form()}</Card>
      </Show>
      <Row>
        <Button
          renderAs="button"
          type="submit"
          layout="primary"
          label={props.submitLabel}
          msIcon="save"
          status={busy() ? 'processing' : undefined}
          isDisabled={busy()}
        />
      </Row>
    </Form>
  );
}
