import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { twc } from '@/styles/twc';

const frame = `
  flex
  flex-col
  gap-1.5
  text-sm
  text-fg-muted
`;

const LabelFrame = twc(
  'label',
  frame,
);

const GroupFrame = twc(
  'div',
  frame,
);

export const FieldError = twc(
  'span',
  `
    text-sm
    text-danger
  `,
);

export type FieldFrameProps = {
  label?: string | undefined;
  help?: string | undefined;
  error?: string | undefined;
};

type Props = FieldFrameProps & {
  // A control that is not a form element (the code editor) cannot sit in a <label>.
  isGroup?: boolean;
  children: JSX.Element;
};

export function FieldFrame(props: Props): JSX.Element {
  const content = (
    <>
      <Show when={props.label}>
        <span>{props.label}</span>
      </Show>
      {props.children}
      <Show when={props.error}>
        <FieldError role="alert">{props.error}</FieldError>
      </Show>
      <Show when={props.help}>
        <span>{props.help}</span>
      </Show>
    </>
  );
  return (
    <Show
      when={props.isGroup}
      fallback={<LabelFrame>{content}</LabelFrame>}
    >
      <GroupFrame>{content}</GroupFrame>
    </Show>
  );
}
