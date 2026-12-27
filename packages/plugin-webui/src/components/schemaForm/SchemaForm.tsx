import {
  createSignal,
  For,
  Match,
  Show,
  Switch,
  untrack,
} from 'solid-js';
import type { JSX } from 'solid-js';
import {
  ApiError,
  describeError,
} from '@/api/client';
import { channels } from '@/api/resources';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { CodeField } from '@/components/ui/CodeField';
import { Field } from '@/components/ui/Field';
import { FieldError } from '@/components/ui/FieldFrame';
import {
  Form,
  Row,
  Stack,
} from '@/components/ui/flow';
import { Picker } from '@/components/ui/Picker';
import { Select } from '@/components/ui/Select';
import { channelOptions } from '@/lib/channels';
import { createLiveResource } from '@/lib/createLiveResource';
import {
  asSchema,
  codeLanguage,
  fieldKind,
  isRequired,
  unwrapNullable,
} from '@/lib/jsonSchema';
import type { JsonSchema } from '@/lib/jsonSchema';
import {
  getPath,
  setPath,
} from '@/lib/objectPath';
import type { Path } from '@/lib/objectPath';
import {
  mappingToYaml,
  parseMapping,
} from '@/lib/yaml';
import { twc } from '@/styles/twc';

type Mapping = Record<string, unknown>;

const Group = twc(
  'fieldset',
  `
    flex
    flex-col
    gap-4
    m-0
    p-4
    rounded-lg
    border
    border-line
  `,
);

const GroupLegend = twc(
  'legend',
  `
    px-1
    text-sm
    font-semibold
    text-fg
  `,
);

const Help = twc(
  'p',
  `
    m-0
    text-xs
    text-fg-muted
  `,
);

const Labeled = twc(
  'div',
  `
    flex
    flex-col
    gap-1.5
  `,
);

const UNSET = '';

type FieldProps = {
  path: Path;
  schema: JsonSchema;
  required: boolean;
  disabled: boolean;
  value: unknown;
  onChange: (value: unknown) => void;
};

const UNSET_HINT = 'unset';

const exampleOf = (schema: JsonSchema): unknown => schema.examples?.[0];

const placeholderFor = (
  schema: JsonSchema,
  required: boolean,
): string | undefined => {
  const example = exampleOf(schema);
  if (typeof example === 'string' || typeof example === 'number') {
    return String(example);
  }
  return required ? undefined : UNSET_HINT;
};

const labelFor = (
  schema: JsonSchema,
  path: Path,
): string => {
  const base = schema.title ?? path[path.length - 1] ?? '';
  return `${base}${schema.default !== undefined ? ` (default: ${JSON.stringify(schema.default)})` : ''}`;
};

function NumberField(props: FieldProps): JSX.Element {
  return (
    <Field
      label={labelFor(
        props.schema,
        props.path,
      )}
      type="number"
      step={fieldKind(props.schema) === 'integer' ? 1 : 'any'}
      min={props.schema.minimum}
      max={props.schema.maximum}
      required={props.required}
      disabled={props.disabled}
      placeholder={placeholderFor(
        props.schema,
        props.required,
      )}
      value={typeof props.value === 'number' ? props.value : UNSET}
      onInput={(e) => props.onChange(e.currentTarget.value === '' ? undefined : e.currentTarget.valueAsNumber)}
    />
  );
}

function StringField(props: FieldProps): JSX.Element {
  return (
    <Field
      label={labelFor(
        props.schema,
        props.path,
      )}
      minlength={props.schema.minLength}
      maxlength={props.schema.maxLength}
      pattern={props.schema.pattern}
      type={props.schema.format === 'uri' ? 'url' : 'text'}
      required={props.required}
      disabled={props.disabled}
      placeholder={placeholderFor(
        props.schema,
        props.required,
      )}
      value={typeof props.value === 'string' ? props.value : UNSET}
      onInput={(e) => props.onChange(e.currentTarget.value === '' ? undefined : e.currentTarget.value)}
    />
  );
}

function EnumField(props: FieldProps): JSX.Element {
  const options = () => (props.schema.enum ?? []).map((option) => ({ value: String(option) }));
  const decode = (raw: string): unknown => (props.schema.enum ?? []).find((option) => String(option) === raw);
  return (
    <Select
      label={labelFor(
        props.schema,
        props.path,
      )}
      value={props.value === undefined ? UNSET : String(props.value)}
      placeholder={props.required ? undefined : 'unset'}
      options={options()}
      onChange={(raw) => props.onChange(raw === UNSET ? undefined : decode(raw))}
    />
  );
}

function ChannelField(props: FieldProps): JSX.Element {
  const list = createLiveResource(
    channels.list,
    ['channels'],
  );
  const current = () => (typeof props.value === 'string' ? props.value : UNSET);
  const initial = untrack(current);
  const options = () => {
    const available = list();
    return available === undefined
      ? [{ value: current() }]
      : channelOptions(
          available,
          initial,
        );
  };
  return (
    <Picker
      label={labelFor(
        props.schema,
        props.path,
      )}
      value={current()}
      placeholder="— pick a channel —"
      emptyLabel={props.required ? undefined : 'unset'}
      options={options().filter((option) => option.value !== UNSET)}
      onChange={(raw) => props.onChange(raw === UNSET ? undefined : raw)}
    />
  );
}

// A boolean that is required or has a default is always one of two values: a checkbox that shows the one in effect.
function BooleanField(props: FieldProps): JSX.Element {
  const fallback = () => props.schema.default;
  return (
    <Show
      when={props.required || typeof fallback() === 'boolean'}
      fallback={(
        <Select
          label={labelFor(
            props.schema,
            props.path,
          )}
          value={props.value === undefined ? UNSET : String(props.value)}
          placeholder="unset"
          options={[
            { value: 'true' },
            { value: 'false' },
          ]}
          onChange={(raw) => props.onChange(raw === UNSET ? undefined : raw === 'true')}
        />
      )}
    >
      <Checkbox
        label={props.schema.title ?? props.path[props.path.length - 1] ?? ''}
        checked={(props.value ?? fallback()) === true}
        onChange={props.onChange}
      />
    </Show>
  );
}

function CodeStringField(props: FieldProps): JSX.Element {
  return (
    <CodeField
      label={labelFor(
        props.schema,
        props.path,
      )}
      lang={codeLanguage(props.schema) ?? 'yaml'}
      value={typeof props.value === 'string' ? props.value : UNSET}
      readOnly={props.disabled}
      onChange={(text) => props.onChange(text === '' ? undefined : text)}
    />
  );
}

// Records, arrays, and anything the generator can't type get a YAML editor;
// empty text means unset.
function FreeformField(props: FieldProps): JSX.Element {
  const [
    text,
    setText,
  ] = createSignal(props.value === undefined ? '' : mappingToYaml(props.value as Mapping));
  const [
    problem,
    setProblem,
  ] = createSignal<string | null>(null);
  const example = (): string | undefined => {
    const value = exampleOf(props.schema);
    return typeof value === 'object' && value !== null ? mappingToYaml(value as Mapping) : undefined;
  };
  const update = (next: string): void => {
    setText(next);
    const parsed = parseMapping(
      next,
      labelFor(
        props.schema,
        props.path,
      ),
    );
    setProblem(parsed.ok ? null : parsed.error);
    if (parsed.ok) {
      props.onChange(parsed.value);
    }
  };
  return (
    <Labeled>
      <CodeField
        label={`${labelFor(
          props.schema,
          props.path,
        )} (YAML)`}
        lang="yaml"
        value={text()}
        readOnly={props.disabled}
        placeholder={example()}
        onChange={update}
      />
      <Show when={problem()}>
        <Card tone="danger">{problem()}</Card>
      </Show>
    </Labeled>
  );
}

// The deepest form field an API issue belongs to, and what is left of its path below that field.
function locateField(
  schema: JsonSchema,
  path: string[],
): { field: string;
  rest: string[]; } | undefined {
  let current = schema;
  let depth = 0;
  for (const segment of path) {
    const next = current.properties?.[segment];
    if (next === undefined) {
      break;
    }
    current = unwrapNullable(asSchema(next));
    depth += 1;
  }
  return depth === 0
    ? undefined
    : {
        field: path.slice(
          0,
          depth,
        ).join('.'),
        rest: path.slice(depth),
      };
}

function ObjectFields(props: {
  path: Path;
  schema: JsonSchema;
  root: Mapping;
  errors: Record<string, string>;
  readOnly: readonly string[];
  onChange: (path: Path, value: unknown) => void;
}): JSX.Element {
  return (
    <For each={Object.entries(props.schema.properties ?? {})}>
      {([
        key,
        raw,
      ]) => {
        const schema = unwrapNullable(asSchema(raw));
        const path = [
          ...props.path,
          key,
        ];
        const required = isRequired(
          props.schema,
          key,
        );
        const disabled = props.readOnly.includes(path.join('.'));
        const value = () => getPath(
          props.root,
          path,
        );
        const onChange = (next: unknown) => props.onChange(
          path,
          next,
        );
        return (
          <Labeled>
            <Switch fallback={(
              <FreeformField
                path={path}
                schema={schema}
                required={required}
                disabled={disabled}
                value={value()}
                onChange={onChange}
              />
            )}
            >
              <Match when={fieldKind(schema) === 'object'}>
                <Group>
                  <GroupLegend>{schema.title ?? key}</GroupLegend>
                  <Show when={schema.description}>
                    <Help>{schema.description}</Help>
                  </Show>
                  <ObjectFields
                    path={path}
                    schema={schema}
                    root={props.root}
                    errors={props.errors}
                    readOnly={props.readOnly}
                    onChange={props.onChange}
                  />
                </Group>
              </Match>
              <Match when={fieldKind(schema) === 'boolean'}>
                <BooleanField
                  path={path}
                  schema={schema}
                  required={required}
                  disabled={disabled}
                  value={value()}
                  onChange={onChange}
                />
              </Match>
              <Match when={fieldKind(schema) === 'enum'}>
                <EnumField
                  path={path}
                  schema={schema}
                  required={required}
                  disabled={disabled}
                  value={value()}
                  onChange={onChange}
                />
              </Match>
              <Match when={fieldKind(schema) === 'integer' || fieldKind(schema) === 'number'}>
                <NumberField
                  path={path}
                  schema={schema}
                  required={required}
                  disabled={disabled}
                  value={value()}
                  onChange={onChange}
                />
              </Match>
              <Match when={fieldKind(schema) === 'channel'}>
                <ChannelField
                  path={path}
                  schema={schema}
                  required={required}
                  disabled={disabled}
                  value={value()}
                  onChange={onChange}
                />
              </Match>
              <Match when={fieldKind(schema) === 'code'}>
                <CodeStringField
                  path={path}
                  schema={schema}
                  required={required}
                  disabled={disabled}
                  value={value()}
                  onChange={onChange}
                />
              </Match>
              <Match when={fieldKind(schema) === 'string'}>
                <StringField
                  path={path}
                  schema={schema}
                  required={required}
                  disabled={disabled}
                  value={value()}
                  onChange={onChange}
                />
              </Match>
            </Switch>
            <Show when={props.errors[path.join('.')]}>
              <FieldError role="alert">{props.errors[path.join('.')]}</FieldError>
            </Show>
            <Show when={fieldKind(schema) !== 'object' && schema.description}>
              <Help>{schema.description}</Help>
            </Show>
          </Labeled>
        );
      }}
    </For>
  );
}

type Props = {
  schema: JsonSchema;
  value: Mapping;
  submitLabel: string;
  /** Fields, as dotted paths, that are shown and cannot be changed. */
  readOnly?: readonly string[];
  /** A first segment of an API issue's path that is not a field of this form (`patch`). */
  issuePrefix?: string;
  /** The field an API error without issues belongs to. */
  fieldOf?: (error: ApiError) => string | undefined;
  onSubmit: (next: Mapping) => Promise<void>;
};

export function SchemaForm(props: Props): JSX.Element {
  const [
    draft,
    setDraft,
  ] = createSignal<Mapping>(props.value);
  const [
    error,
    setError,
  ] = createSignal<string | null>(null);
  const [
    fieldErrors,
    setFieldErrors,
  ] = createSignal<Record<string, string>>({});
  const [
    busy,
    setBusy,
  ] = createSignal(false);
  const [
    saved,
    setSaved,
  ] = createSignal(false);

  const change = (
    path: Path,
    value: unknown,
  ): void => {
    setSaved(false);
    setDraft((current) => setPath(
      current,
      path,
      value,
    ));
  };

  const fail = (err: unknown): void => {
    const issues = err instanceof ApiError ? err.issues : [];
    if (issues.length === 0) {
      const field = err instanceof ApiError ? props.fieldOf?.(err) : undefined;
      if (field === undefined) {
        setError(describeError(err));
      } else {
        setFieldErrors({ [field]: describeError(err) });
      }
      return;
    }
    const placed: Record<string, string> = {};
    const unplaced: string[] = [];
    for (const issue of issues) {
      const path = issue.path[0] === props.issuePrefix ? issue.path.slice(1) : issue.path;
      const located = locateField(
        props.schema,
        path,
      );
      if (located === undefined) {
        unplaced.push(path.length > 0 ? `${path.join('.')}: ${issue.message}` : issue.message);
      } else {
        const message = located.rest.length > 0 ? `${located.rest.join('.')}: ${issue.message}` : issue.message;
        const existing = placed[located.field];
        placed[located.field] = existing === undefined ? message : `${existing}; ${message}`;
      }
    }
    setFieldErrors(placed);
    if (unplaced.length > 0) {
      setError(unplaced.join('; '));
    }
  };

  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    setBusy(true);
    try {
      await props.onSubmit(draft());
      setSaved(true);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form onSubmit={submit}>
      <Stack>
        <ObjectFields
          path={[]}
          schema={props.schema}
          root={draft()}
          errors={fieldErrors()}
          readOnly={props.readOnly ?? []}
          onChange={change}
        />
      </Stack>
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
          status={busy() ? 'processing' : saved() ? 'success' : undefined}
          isDisabled={busy()}
        />
      </Row>
    </Form>
  );
}
