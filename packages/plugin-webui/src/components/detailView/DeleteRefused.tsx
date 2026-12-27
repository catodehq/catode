import type { JSX } from 'solid-js';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  Actions,
  Stack,
} from '@/components/ui/flow';
import { twc } from '@/styles/twc';

const Title = twc(
  'strong',
  `
    font-semibold
    text-warn
  `,
);

type Props = {
  /** One entry, as in "This channel is in use". */
  noun: string;
  reasons: string;
  onForce: () => void;
  onKeep: () => void;
};

export function DeleteRefused(props: Props): JSX.Element {
  return (
    <Card tone="warn">
      <Stack>
        <Title>{`This ${props.noun} is in use`}</Title>
        <p>
          {props.reasons}
          . Deleting it anyway removes it from there.
        </p>
        <Actions>
          <Button
            renderAs="button"
            layout="danger-solid"
            size="md"
            msIcon="delete"
            label="Delete anyway"
            onClick={props.onForce}
          />
          <Button
            renderAs="button"
            layout="secondary"
            size="md"
            label="Keep it"
            onClick={props.onKeep}
          />
        </Actions>
      </Stack>
    </Card>
  );
}
