import {
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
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
import { createFormErrors } from '@/lib/createFormErrors';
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
  const errors = createFormErrors({
    fields: [
      'name',
      'schedule',
      'description',
      'command',
    ],
    codes: {
      cron_already_exists: 'name',
      webhook_already_exists: 'name',
      cron_command_role_exceeded: 'command',
      webhook_command_role_exceeded: 'command',
    },
  });
  const [
    busy,
    setBusy,
  ] = createSignal(false);

  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    errors.clear();
    const command = parseCommandEnvelope(
      commandText(),
      'Command',
    );
    if (!command.ok) {
      errors.set(
        'command',
        command.error,
      );
      return;
    }
    if (command.value === undefined) {
      errors.set(
        'command',
        'Command is required',
      );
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
      errors.fail(err);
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
        error={errors.of('name')}
        onInput={(e) => setName(e.currentTarget.value)}
      />
      <Show when={props.withSchedule}>
        <Field
          label="Schedule (cron expression)"
          placeholder="0 3 * * *"
          value={schedule()}
          error={errors.of('schedule')}
          onInput={(e) => setSchedule(e.currentTarget.value)}
        />
      </Show>
      <Field
        label="Description"
        placeholder="optional"
        value={description()}
        error={errors.of('description')}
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
        error={errors.of('command')}
        onChange={setCommandText}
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
