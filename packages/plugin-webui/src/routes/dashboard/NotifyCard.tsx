import {
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { notifications } from '@/api/resources';
import type { NotificationSeverity } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Field } from '@/components/ui/Field';
import {
  Actions,
  Fields,
} from '@/components/ui/flow';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { Select } from '@/components/ui/Select';
import { createActionRunner } from '@/lib/createActionRunner';
import { createFormErrors } from '@/lib/createFormErrors';
import {
  Panel,
  PanelBody,
  PanelHeader,
  PanelTitle,
} from '@/routes/dashboard/parts';

const SEVERITIES: NotificationSeverity[] = [
  'info',
  'success',
  'warning',
  'error',
];

export function NotifyCard(): JSX.Element {
  const errors = createFormErrors({
    fields: [
      'title',
      'body',
      'severity',
      'duration',
    ],
    codes: { invalid_duration: 'duration' },
  });
  const actions = createActionRunner(errors);
  const [
    title,
    setTitle,
  ] = createSignal('');
  const [
    body,
    setBody,
  ] = createSignal('');
  const [
    severity,
    setSeverity,
  ] = createSignal<NotificationSeverity>('info');
  const [
    duration,
    setDuration,
  ] = createSignal('15s');
  const [
    emergency,
    setEmergency,
  ] = createSignal(false);

  const send = actions.run(
    'send',
    async () => {
      const text = body().trim();
      const heading = title().trim();
      if (heading === '' && text === '') {
        errors.set(
          'title',
          'Give the notification a title or a body',
        );
        return;
      }
      await notifications.show({
        ...(heading !== '' ? { title: heading } : {}),
        ...(text !== '' ? { body: text } : {}),
        severity: severity(),
        duration: duration().trim() === '' ? '15s' : duration().trim(),
        ...(emergency() ? { emergency: true } : {}),
      });
      setTitle('');
      setBody('');
    },
  );

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>
          <MaterialSymbol
            size={16}
            symbol="notifications"
          />
          Notify
        </PanelTitle>
      </PanelHeader>
      <PanelBody>
        <Show when={actions.error()}>
          <Card tone="danger">{actions.error()}</Card>
        </Show>
        <Field
          label="Title"
          placeholder="Fire drill at 14:00"
          value={title()}
          error={errors.of('title')}
          onInput={(e) => setTitle(e.currentTarget.value)}
        />
        <Field
          label="Body"
          placeholder="optional"
          value={body()}
          error={errors.of('body')}
          onInput={(e) => setBody(e.currentTarget.value)}
        />
        <Fields>
          <Select
            label="Severity"
            value={severity()}
            error={errors.of('severity')}
            options={SEVERITIES.map((value) => ({ value }))}
            onChange={(value) => setSeverity(SEVERITIES.find((s) => s === value) ?? 'info')}
          />
          <Field
            label="Show for"
            placeholder="15s"
            value={duration()}
            error={errors.of('duration')}
            onInput={(e) => setDuration(e.currentTarget.value)}
          />
        </Fields>
        <Checkbox
          label="Emergency (shows above the lock screen)"
          checked={emergency()}
          onChange={setEmergency}
        />
        <Actions>
          <Button
            renderAs="button"
            layout="primary"
            size="md"
            label="Send"
            msIcon="send"
            status={actions.status('send')}
            onClick={() => void send()}
          />
        </Actions>
      </PanelBody>
    </Panel>
  );
}
