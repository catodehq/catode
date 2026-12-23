import {
  createSignal,
  onCleanup,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { Button } from '@/components/ui/Button';
import { twc } from '@/styles/twc';

const DISARM_MS = 5_000;
// The confirm button appears where the pointer already is: a double click must not reach it.
const READY_MS = 400;

const Confirmation = twc(
  'span',
  `
    flex
    items-center
    gap-2
  `,
);

type Props = {
  label: string;
  msIcon: string;
  status?: 'success' | 'processing' | undefined;
  onConfirm: () => void;
};

export function ConfirmButton(props: Props): JSX.Element {
  const [
    armed,
    setArmed,
  ] = createSignal(false);
  const [
    ready,
    setReady,
  ] = createSignal(false);
  let disarmTimer: ReturnType<typeof setTimeout> | undefined;
  let readyTimer: ReturnType<typeof setTimeout> | undefined;

  const disarm = (): void => {
    clearTimeout(disarmTimer);
    clearTimeout(readyTimer);
    setArmed(false);
    setReady(false);
  };

  const arm = (): void => {
    setArmed(true);
    readyTimer = setTimeout(
      () => setReady(true),
      READY_MS,
    );
    disarmTimer = setTimeout(
      disarm,
      DISARM_MS,
    );
  };

  const confirm = (): void => {
    disarm();
    props.onConfirm();
  };

  onCleanup(disarm);

  return (
    <Show
      when={armed()}
      fallback={(
        <Button
          renderAs="button"
          layout="danger"
          size="md"
          label={props.label}
          msIcon={props.msIcon}
          status={props.status}
          onClick={arm}
        />
      )}
    >
      <Confirmation>
        <Button
          renderAs="button"
          layout="danger-solid"
          size="md"
          label={`Yes, ${props.label.toLowerCase()}`}
          msIcon={props.msIcon}
          isDisabled={!ready()}
          onClick={confirm}
        />
        <Button
          renderAs="button"
          layout="secondary"
          size="md"
          label="Cancel"
          onClick={disarm}
        />
      </Confirmation>
    </Show>
  );
}
