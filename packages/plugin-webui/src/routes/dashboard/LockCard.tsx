import {
  createSignal,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { lock } from '@/api/resources';
import type { LockState } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Actions } from '@/components/ui/flow';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { createActionRunner } from '@/lib/createActionRunner';
import { createFormErrors } from '@/lib/createFormErrors';
import {
  Panel,
  PanelBody,
  PanelHeader,
  PanelTitle,
  Pill,
  StatLabel,
  Stats,
  StatValue,
} from '@/routes/dashboard/parts';

type Props = {
  state: LockState | undefined;
};

export function LockCard(props: Props): JSX.Element {
  const errors = createFormErrors({
    fields: ['duration'],
    codes: { invalid_duration: 'duration' },
  });
  const actions = createActionRunner(errors);
  const [
    duration,
    setDuration,
  ] = createSignal('');

  const engage = actions.run(
    'lock',
    async () => {
      const value = duration().trim();
      await lock.lock(value === '' ? undefined : { duration: value });
    },
  );
  const release = actions.run(
    'unlock',
    async () => {
      await lock.unlock();
    },
  );

  return (
    <Panel>
      <PanelHeader>
        <PanelTitle>
          <MaterialSymbol
            size={16}
            symbol="lock"
          />
          Lock screen
        </PanelTitle>
        <Show
          when={props.state?.locked}
          fallback={<Pill tone="ok">Unlocked</Pill>}
        >
          <Pill tone="warn">Locked</Pill>
        </Show>
      </PanelHeader>
      <PanelBody>
        <Show when={actions.error()}>
          <Card tone="danger">{actions.error()}</Card>
        </Show>
        <Show
          when={props.state?.locked}
          fallback={(
            <>
              <Field
                label="Auto-unlock after (optional)"
                placeholder='e.g. "30min", "2h" — blank locks indefinitely'
                value={duration()}
                error={errors.of('duration')}
                onInput={(e) => setDuration(e.currentTarget.value)}
              />
              <Actions>
                <Button
                  renderAs="button"
                  layout="primary"
                  size="md"
                  label="Lock"
                  msIcon="lock"
                  status={actions.status('lock')}
                  onClick={() => void engage()}
                />
              </Actions>
            </>
          )}
        >
          <Stats>
            <StatLabel>Channel</StatLabel>
            <StatValue>{props.state?.channel ?? 'none (plain LOCKED screen)'}</StatValue>
          </Stats>
          <Actions>
            <Button
              renderAs="button"
              layout="primary"
              size="md"
              label="Unlock"
              msIcon="lock_open"
              status={actions.status('unlock')}
              onClick={() => void release()}
            />
          </Actions>
        </Show>
      </PanelBody>
    </Panel>
  );
}
