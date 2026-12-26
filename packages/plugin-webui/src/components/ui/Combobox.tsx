import {
  createMemo,
  createSignal,
  createUniqueId,
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { FieldFrame } from '@/components/ui/FieldFrame';
import type { FieldFrameProps } from '@/components/ui/FieldFrame';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { filterOptions } from '@/lib/filterOptions';
import type { ComboboxOption } from '@/lib/filterOptions';
import { groupItems } from '@/lib/groupItems';
import { twc } from '@/styles/twc';

const Anchor = twc(
  'div',
  `
    relative
  `,
);

const Input = twc(
  'input',
  `
    w-full
    h-10
    pr-9
    pl-3
    rounded-md
    bg-raised
    text-sm
    text-fg
    placeholder:text-fg-faint
    focus:outline-2
    focus:outline-accent
    aria-invalid:outline-2
    aria-invalid:outline-danger
    aria-invalid:focus:outline-danger
  `,
);

const Toggle = twc(
  'button',
  `
    absolute
    top-0
    right-0
    flex
    h-10
    w-9
    cursor-pointer
    items-center
    justify-center
    text-fg-muted
    hover:text-fg
  `,
);

const List = twc(
  'ul',
  `
    absolute
    top-full
    right-0
    z-1
    mt-1
    flex
    w-max
    min-w-full
    max-w-64
    max-h-72
    flex-col
    overflow-y-auto
    rounded-md
    bg-raised
    py-1
    shadow-2xl
  `,
);

const GroupHeading = twc(
  'li',
  `
    sticky
    top-0
    not-first:mt-1
    mb-1
    bg-surface
    px-3
    py-1.5
    text-xs
    font-semibold
    text-fg-muted
  `,
);

const Option = twc(
  'li',
  `
    flex
    cursor-pointer
    flex-col
    gap-0.5
    px-3
    py-1.5
    text-sm
    text-fg
  `,
  {
    variants: {
      isActive: {
        true: `
          bg-raised-hover
        `,
      },
    },
  },
);

const OptionLabel = twc(
  'span',
  `
    min-w-0
    truncate
  `,
  {
    variants: {
      isCurrent: {
        true: `
          font-semibold
          text-accent
        `,
      },
    },
  },
);

const Note = twc(
  'span',
  `
    min-w-0
    truncate
    text-xs
    text-fg-muted
  `,
);

/** A text input that offers `options` in a list. It accepts any text, unless `isStrict`: then typing only filters. */
export function Combobox(props: FieldFrameProps & {
  value: string;
  options: ComboboxOption[];
  placeholder?: string | undefined;
  isInvalid?: boolean | undefined;
  isStrict?: boolean | undefined;
  onChange: (value: string) => void;
}): JSX.Element {
  const listId = createUniqueId();
  let anchor: HTMLDivElement | undefined;
  let input: HTMLInputElement | undefined;
  const [
    isOpen,
    setOpen,
  ] = createSignal(false);
  const [
    query,
    setQuery,
  ] = createSignal('');
  const [
    active,
    setActive,
  ] = createSignal(-1);

  const [
    typed,
    setTyped,
  ] = createSignal<string>();

  const groups = createMemo(() => groupItems(
    filterOptions(
      props.options,
      query(),
    ),
    (option) => option.group,
  ));
  const shown = createMemo(() => groups().flatMap((group) => group.items));
  const currentLabel = (): string => {
    const current = props.options.find((option) => option.value === props.value);
    return props.value === '' ? '' : current?.label ?? props.value;
  };
  const text = (): string => (props.isStrict ? typed() ?? currentLabel() : props.value);
  const optionId = (index: number): string => `${listId}-${index.toString()}`;

  const open = (filter = ''): void => {
    setQuery(filter);
    setActive(props.isStrict && filter !== '' ? 0 : -1);
    setOpen(true);
    queueMicrotask(() => document.getElementById(listId)?.scrollIntoView({ block: 'nearest' }));
  };
  const close = (): void => {
    setOpen(false);
    setActive(-1);
    setTyped(undefined);
  };
  const choose = (option: ComboboxOption): void => {
    props.onChange(option.value);
    close();
  };
  const move = (step: 1 | -1): void => {
    if (!isOpen()) {
      open();
      return;
    }
    const count = shown().length;
    if (count === 0) {
      return;
    }
    const start = step === 1 ? -1 : count;
    const next = ((active() < 0 ? start : active()) + step + count) % count;
    setActive(next);
    document.getElementById(optionId(next))?.scrollIntoView({ block: 'nearest' });
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (!isOpen()) {
      return;
    }
    if (event.key === 'Escape') {
      close();
      return;
    }
    const option = shown()[active()];
    if (event.key === 'Enter' && option !== undefined) {
      event.preventDefault();
      choose(option);
    }
  };

  return (
    <FieldFrame
      label={props.label}
      help={props.help}
      error={props.error}
      isGroup
    >
      <Anchor
        ref={anchor}
        onFocusOut={(event) => {
          if (!anchor?.contains(event.relatedTarget as Node | null)) {
            close();
          }
        }}
      >
        <Input
          ref={input}
          role="combobox"
          autocomplete="off"
          aria-label={props.label}
          aria-autocomplete="list"
          aria-expanded={isOpen()}
          aria-controls={listId}
          aria-activedescendant={active() < 0 ? undefined : optionId(active())}
          aria-invalid={props.error !== undefined || props.isInvalid === true}
          placeholder={props.placeholder}
          value={text()}
          onInput={(event) => {
            if (props.isStrict) {
              setTyped(event.currentTarget.value);
            } else {
              props.onChange(event.currentTarget.value);
            }
            open(event.currentTarget.value);
          }}
          onClick={() => {
            if (isOpen()) {
              return;
            }
            open();
            if (props.isStrict) {
              input?.select();
            }
          }}
          onKeyDown={onKeyDown}
        />
        <Toggle
          type="button"
          tabIndex={-1}
          aria-label="Show options"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            if (isOpen()) {
              close();
              return;
            }
            input?.focus();
            open();
          }}
        >
          <MaterialSymbol
            size={16}
            symbol="expand_more"
          />
        </Toggle>
        <Show when={isOpen() && shown().length > 0}>
          <List
            id={listId}
            role="listbox"
          >
            <For each={groups()}>
              {(group) => (
                <>
                  <Show when={group.name}>
                    <GroupHeading role="presentation">{group.name}</GroupHeading>
                  </Show>
                  <For each={group.items}>
                    {(option) => {
                      const index = (): number => shown().indexOf(option);
                      return (
                        <Option
                          id={optionId(index())}
                          role="option"
                          aria-selected={option.value === props.value}
                          isActive={active() === index()}
                          onPointerDown={(event) => event.preventDefault()}
                          onPointerEnter={() => setActive(index())}
                          onClick={() => choose(option)}
                        >
                          <OptionLabel isCurrent={option.value === props.value}>{option.label ?? option.value}</OptionLabel>
                          <Show when={option.note}>
                            <Note>{option.note}</Note>
                          </Show>
                        </Option>
                      );
                    }}
                  </For>
                </>
              )}
            </For>
          </List>
        </Show>
      </Anchor>
    </FieldFrame>
  );
}
