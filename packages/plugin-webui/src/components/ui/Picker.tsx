import { Show } from 'solid-js';
import type { JSX } from 'solid-js';
import { Combobox } from '@/components/ui/Combobox';
import type { FieldFrameProps } from '@/components/ui/FieldFrame';
import { Select } from '@/components/ui/Select';
import type { ComboboxOption } from '@/lib/filterOptions';
import { hasCoarsePointer } from '@/lib/pointer';

/** One of `options`: a list with a filter for a mouse, the native select for a finger. */
export function Picker(props: FieldFrameProps & {
  value: string;
  options: ComboboxOption[];
  placeholder?: string | undefined;
  /** Adds an option that clears the value. */
  emptyLabel?: string | undefined;
  onChange: (value: string) => void;
}): JSX.Element {
  const withEmpty = (): ComboboxOption[] => (props.emptyLabel === undefined
    ? props.options
    : [
        {
          value: '',
          label: props.emptyLabel,
        },
        ...props.options,
      ]);
  return (
    <Show
      when={hasCoarsePointer()}
      fallback={(
        <Combobox
          label={props.label}
          help={props.help}
          error={props.error}
          value={props.value}
          options={withEmpty()}
          placeholder={props.emptyLabel ?? props.placeholder}
          isStrict
          onChange={props.onChange}
        />
      )}
    >
      <Select
        label={props.label}
        help={props.help}
        error={props.error}
        value={props.value}
        options={props.options}
        placeholder={props.emptyLabel ?? props.placeholder}
        onChange={props.onChange}
      />
    </Show>
  );
}
