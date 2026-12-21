import {
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { describeError } from '@/api/client';
import type { CommandEnvelope } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { CodeField } from '@/components/ui/CodeField';
import { Field } from '@/components/ui/Field';
import {
  Form,
  Row,
} from '@/components/ui/flow';
import {
  mappingToYaml,
  parseCommandEnvelope,
} from '@/lib/yaml';

export type AutomationValues = {
  name: string;
  schedule?: string | undefined;
  command: CommandEnvelope;
  enabled: boolean;
  description?: string | undefined;
};

type Props = {
  withSchedule: boolean;
  initial?: Partial<AutomationValues>;
  nameDisabled?: boolean;
  submitLabel: string;
  onSubmit: (values: AutomationValues) => Promise<void>;
};

const COMMAND_PLACEHOLDER = 'scripts:run:\n  name: reboot-signage\n';

export function AutomationForm(props: Props): JSX.Element {
  const [
    name,
    setName,
  ] = createSignal(props.initial?.name ?? '');
  const [
    schedule,
    setSchedule,
  ] = createSignal(props.initial?.schedule ?? '');
  const [
    description,
    setDescription,
  ] = createSignal(props.initial?.description ?? '');
  const [
    enabled,
    setEnabled,
  ] = createSignal(props.initial?.enabled ?? true);
  const [
    commandText,
    setCommandText,
  ] = createSignal(props.initial?.command !== undefined ? mappingToYaml(props.initial.command) : COMMAND_PLACEHOLDER);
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
    const command = parseCommandEnvelope(
      commandText(),
      'Command',
    );
    if (!command.ok) {
      setError(command.error);
      return;
    }
    if (command.value === undefined) {
      setError('Command is required');
      return;
    }
    const desc = description().trim();
    const values: AutomationValues = {
      name: name().trim(),
      ...(props.withSchedule ? { schedule: schedule().trim() } : {}),
      command: command.value,
      enabled: enabled(),
      ...(desc !== '' ? { description: desc } : {}),
    };
    setBusy(true);
    try {
      await props.onSubmit(values);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form onSubmit={submit}>
      <Field
        label="Name"
        placeholder="nightly-refresh"
        value={name()}
        disabled={props.nameDisabled ?? false}
        onInput={(e) => setName(e.currentTarget.value)}
      />
      <Show when={props.withSchedule}>
        <Field
          label="Schedule (cron expression)"
          placeholder="0 3 * * *"
          value={schedule()}
          onInput={(e) => setSchedule(e.currentTarget.value)}
        />
      </Show>
      <Field
        label="Description"
        placeholder="optional"
        value={description()}
        onInput={(e) => setDescription(e.currentTarget.value)}
      />
      <Checkbox
        label="Enabled"
        checked={enabled()}
        onChange={setEnabled}
      />
      <CodeField
        label="Command (YAML, one command)"
        lang="yaml"
        value={commandText()}
        onChange={setCommandText}
      />
      <Show when={error()}>
        <Card tone="danger">{error()}</Card>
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
