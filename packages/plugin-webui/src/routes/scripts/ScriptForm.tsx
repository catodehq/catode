import {
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import type { ScriptInput } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CodeField } from '@/components/ui/CodeField';
import { Field } from '@/components/ui/Field';
import {
  Form,
  Row,
} from '@/components/ui/flow';
import { createFormErrors } from '@/lib/createFormErrors';
import type { FieldIssue } from '@/lib/createFormErrors';
import {
  parseSteps,
  stepsToYaml,
} from '@/lib/yaml';

type Props = {
  initial?: ScriptInput;
  nameDisabled?: boolean;
  submitLabel: string;
  onSubmit: (values: ScriptInput) => Promise<void>;
};

const STEPS_PLACEHOLDER = [
  '- outputs:flash:',
  '    output: main',
  '    channel: clock',
  '    duration: 30s',
  '- scripts:sleep:',
  '    duration: 30s',
  '- outputs:refresh:',
  '    output: main',
  '',
].join('\n');

const STEPS_HELP = 'A list of commands, run in order. `scripts:sleep` waits; '
  + '`scripts:parallel` runs its `branches` side by side.';

// The API counts steps from 0; a person reading a list counts from 1.
const describeStepIssue = (issue: FieldIssue): string => {
  const [
    index,
    ...rest
  ] = issue.path;
  if (index === undefined || !/^\d+$/.test(index)) {
    return issue.message;
  }
  const where = rest.length > 0 ? ` (${rest.join('.')})` : '';
  return `Step ${(Number(index) + 1).toString()}${where}: ${issue.message}`;
};

export function ScriptForm(props: Props): JSX.Element {
  const [
    name,
    setName,
  ] = createSignal(props.initial?.name ?? '');
  const [
    description,
    setDescription,
  ] = createSignal(props.initial?.description ?? '');
  const [
    stepsText,
    setStepsText,
  ] = createSignal(props.initial !== undefined ? stepsToYaml(props.initial.steps) : STEPS_PLACEHOLDER);
  const errors = createFormErrors({
    fields: [
      'name',
      'description',
      'steps',
    ],
    codes: {
      script_already_exists: 'name',
      script_step_role_exceeded: 'steps',
    },
  });
  const [
    busy,
    setBusy,
  ] = createSignal(false);

  const stepsError = (): string | undefined => {
    const issues = errors.issues('steps');
    return issues.length > 0 ? issues.map(describeStepIssue).join('; ') : undefined;
  };

  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    errors.clear();
    const steps = parseSteps(stepsText());
    if (!steps.ok) {
      errors.set(
        'steps',
        steps.error,
      );
      return;
    }
    const desc = description().trim();
    setBusy(true);
    try {
      await props.onSubmit({
        name: name().trim(),
        steps: steps.value,
        ...(desc !== '' ? { description: desc } : {}),
      });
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
        placeholder="morning-routine"
        value={name()}
        disabled={props.nameDisabled ?? false}
        error={errors.of('name')}
        onInput={(e) => setName(e.currentTarget.value)}
      />
      <Field
        label="Description"
        placeholder="optional"
        value={description()}
        error={errors.of('description')}
        onInput={(e) => setDescription(e.currentTarget.value)}
      />
      <CodeField
        label="Steps (YAML)"
        lang="yaml"
        help={STEPS_HELP}
        value={stepsText()}
        error={stepsError()}
        onChange={setStepsText}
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
