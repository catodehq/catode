import {
  createSignal,
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { createStore } from 'solid-js/store';
import { outputs } from '@/api/resources';
import type {
  Layout,
  LayoutInput,
} from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Combobox } from '@/components/ui/Combobox';
import { Field } from '@/components/ui/Field';
import { FieldError } from '@/components/ui/FieldFrame';
import {
  Fields,
  Form,
  Row,
  SectionTitle,
  Stack,
} from '@/components/ui/flow';
import { Muted } from '@/components/ui/text';
import {
  createFormErrors,
  describeIssue,
} from '@/lib/createFormErrors';
import type { FieldIssue } from '@/lib/createFormErrors';
import { createLiveResource } from '@/lib/createLiveResource';
import { AreaPreview } from '@/routes/layouts/AreaPreview';
import { useLayouts } from '@/routes/layouts/context';
import {
  isUndisplayed,
  outputOptions,
} from '@/routes/layouts/outputOptions';
import { twc } from '@/styles/twc';

const Editor = twc(
  'div',
  `
    flex
    flex-col
    gap-6
    @3xl:flex-row
    @3xl:items-start
  `,
);

const EditorMain = twc(
  'div',
  `
    flex
    flex-col
    gap-4
    min-w-0
    @3xl:flex-1
  `,
);

const PreviewPane = twc(
  'div',
  `
    sticky
    top-0
    z-10
    flex
    flex-col
    min-w-0
    @max-3xl:-top-(--detail-pad)
    @max-3xl:order-first
    @max-3xl:gap-2
    @max-3xl:-mx-(--detail-pad)
    @max-3xl:-mt-(--detail-pad)
    @max-3xl:px-(--detail-pad)
    @max-3xl:py-3
    @max-3xl:bg-bar
    @max-3xl:shadow-xl
    @max-3xl:shadow-sunken/90
    @3xl:flex-[1.3]
    @3xl:gap-4
    @3xl:rounded-xl
    @3xl:bg-surface
    @3xl:p-4
  `,
);

const AreaList = twc(
  'div',
  `
    flex
    flex-col
    gap-2
  `,
);

const AreaCard = twc(
  'div',
  `
    flex
    flex-col
    gap-2.5
    rounded-xl
    bg-ground
    p-3
  `,
  {
    variants: {
      isSelected: {
        true: `
          bg-linear-to-b
          from-accent/4
          to-accent/4
          outline-2
          -outline-offset-2
          outline-accent
        `,
      },
    },
  },
);

const AreaIdentity = twc(
  'div',
  `
    flex
    items-end
    gap-2
  `,
);

const AreaCell = twc(
  'div',
  `
    flex
    flex-col
    flex-1
    min-w-0
  `,
);

const AreaNote = twc(
  'p',
  `
    text-xs
    text-fg-muted
  `,
);

const AreaNumbers = twc(
  'div',
  `
    grid
    grid-cols-4
    gap-2
  `,
);

const NumberBox = twc(
  'label',
  `
    flex
    items-center
    gap-1.5
    h-10
    px-2.5
    rounded-md
    bg-raised
    text-xs
    text-fg-muted
    focus-within:outline-2
    focus-within:outline-accent
  `,
  {
    variants: {
      isInvalid: {
        true: `
          outline-2
          outline-danger
          focus-within:outline-danger
        `,
      },
    },
  },
);

const NumberInput = twc(
  'input',
  `
    flex-1
    min-w-0
    w-full
    bg-transparent
    text-right
    font-mono
    text-sm
    text-fg
    outline-none
    [appearance:textfield]
    [&::-webkit-inner-spin-button]:appearance-none
  `,
);

const NUMBERS = [
  {
    field: 'x',
    label: 'X',
    min: 0,
  },
  {
    field: 'y',
    label: 'Y',
    min: 0,
  },
  {
    field: 'width',
    label: 'W',
    min: 1,
  },
  {
    field: 'height',
    label: 'H',
    min: 1,
  },
] as const;

type AreaRow = {
  key: string;
  x: string;
  y: string;
  width: string;
  height: string;
  output: string;
};

const NEW_AREA: AreaRow = {
  key: '',
  x: '0',
  y: '0',
  width: '100',
  height: '100',
  output: '',
};

const rowsFrom = (layout: Partial<Layout> | undefined): AreaRow[] => Object.entries(layout?.areas ?? {}).map(([
  key,
  area,
]) => ({
  key,
  x: area.x.toString(),
  y: area.y.toString(),
  width: area.width.toString(),
  height: area.height.toString(),
  output: area.output === key ? '' : area.output,
}));

type Props = {
  initial?: Partial<Layout>;
  nameDisabled?: boolean;
  submitLabel: string;
  onSubmit: (values: LayoutInput) => Promise<void>;
};

type Built
  = | { ok: true;
    areas: NonNullable<LayoutInput['areas']>; }
    | { ok: false;
      error: string;
      path: string[]; };

function buildAreas(rows: AreaRow[]): Built {
  const areas: NonNullable<LayoutInput['areas']> = {};
  for (const row of rows) {
    const key = row.key.trim();
    if (key === '') {
      return {
        ok: false,
        error: 'Name the area',
        path: [key],
      };
    }
    if (key in areas) {
      return {
        ok: false,
        error: `Two areas are named '${key}'`,
        path: [key],
      };
    }
    const notNumeric = NUMBERS.find((number) => row[number.field].trim() === '' || Number.isNaN(Number(row[number.field])));
    if (notNumeric !== undefined) {
      return {
        ok: false,
        error: 'Not a number',
        path: [
          key,
          notNumeric.field,
        ],
      };
    }
    const x = Number(row.x);
    const y = Number(row.y);
    const width = Number(row.width);
    const height = Number(row.height);
    const output = row.output.trim();
    areas[key] = {
      x,
      y,
      width,
      height,
      ...(output !== '' ? { output } : {}),
    };
  }
  return {
    ok: true,
    areas,
  };
}

export function LayoutForm(props: Props): JSX.Element {
  const [
    name,
    setName,
  ] = createSignal(props.initial?.name ?? '');
  const [
    order,
    setOrder,
  ] = createSignal((props.initial?.order ?? 0).toString());
  const [
    visible,
    setVisible,
  ] = createSignal(props.initial?.visible ?? true);
  const [
    rows,
    setRows,
  ] = createStore<AreaRow[]>(rowsFrom(props.initial));
  const errors = createFormErrors({
    fields: [
      'name',
      'order',
      'areas',
    ],
    codes: { layout_already_exists: 'name' },
  });
  const [
    busy,
    setBusy,
  ] = createSignal(false);

  const [
    selected,
    setSelected,
  ] = createSignal<number | null>(null);

  const areaIssues = (key: string): FieldIssue[] => errors.issues('areas').filter((issue) => issue.path[0] === key.trim());
  const otherAreaIssues = (): string => {
    const keys = new Set(rows.map((row) => row.key.trim()));
    return errors.issues('areas')
      .filter((issue) => issue.path[0] === undefined || !keys.has(issue.path[0]))
      .map((issue) => describeIssue(
        issue.path,
        issue.message,
      ))
      .join('; ');
  };

  const { list: savedLayouts } = useLayouts();
  const existingOutputs = createLiveResource(
    outputs.list,
    ['outputs'],
  );
  const shownBy = (row: AreaRow): string => row.output.trim() || row.key.trim();
  const optionsFor = (row: AreaRow) => outputOptions(
    row.key,
    {
      outputs: existingOutputs() ?? [],
      layouts: savedLayouts() ?? [],
      otherAreaOutputs: rows.filter((other) => other !== row).map(shownBy),
    },
  );
  const undisplayed = (row: AreaRow): string | undefined => {
    const loaded = existingOutputs();
    return loaded !== undefined && isUndisplayed(
      shownBy(row),
      loaded,
    )
      ? shownBy(row)
      : undefined;
  };

  const preview = () => rows.map((row) => ({
    key: row.key || '?',
    output: row.output || row.key,
    x: Number(row.x) || 0,
    y: Number(row.y) || 0,
    width: Number(row.width) || 0,
    height: Number(row.height) || 0,
  }));

  const addRow = () => setRows(
    rows.length,
    { ...NEW_AREA },
  );
  const removeRow = (index: number) => setRows((current) => current.filter((
    _,
    i,
  ) => i !== index));

  const submit = async (event: Event): Promise<void> => {
    event.preventDefault();
    errors.clear();
    const orderValue = Number(order());
    if (Number.isNaN(orderValue)) {
      errors.set(
        'order',
        'Order must be a number',
      );
      return;
    }
    const built = buildAreas(rows);
    if (!built.ok) {
      errors.set(
        'areas',
        built.error,
        built.path,
      );
      return;
    }
    setBusy(true);
    try {
      await props.onSubmit({
        name: name().trim(),
        visible: visible(),
        order: orderValue,
        areas: built.areas,
      });
    } catch (err) {
      errors.fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form onSubmit={submit}>
      <Editor>
        <EditorMain>
          <Card>
            <Stack>
              <SectionTitle>Layout</SectionTitle>
              <Fields>
                <Field
                  label="Name"
                  placeholder="split"
                  value={name()}
                  disabled={props.nameDisabled ?? false}
                  error={errors.of('name')}
                  onInput={(e) => setName(e.currentTarget.value)}
                />
                <Field
                  label="Stacking order"
                  type="number"
                  value={order()}
                  error={errors.of('order')}
                  onInput={(e) => setOrder(e.currentTarget.value)}
                />
              </Fields>
              <Checkbox
                label="Visible"
                checked={visible()}
                onChange={setVisible}
              />
            </Stack>
          </Card>

          <Card>
            <Stack>
              <Row>
                <SectionTitle>Areas</SectionTitle>
                <Button
                  renderAs="button"
                  layout="ghost-success"
                  size="md"
                  label="Add area"
                  msIcon="add"
                  onClick={addRow}
                />
              </Row>
              <Show when={otherAreaIssues()}>
                <FieldError role="alert">{otherAreaIssues()}</FieldError>
              </Show>
              <Show when={rows.length > 0}>
                <AreaList>
                  <For each={rows}>
                    {(
                      row,
                      index,
                    ) => (
                      <AreaCard
                        isSelected={selected() === index()}
                        onFocusIn={() => setSelected(index())}
                      >
                        <AreaIdentity>
                          <AreaCell>
                            <Field
                              label="Area name"
                              aria-invalid={areaIssues(row.key).some((issue) => issue.path.length === 1)}
                              placeholder="left"
                              value={row.key}
                              onInput={(e) => setRows(
                                index(),
                                'key',
                                e.currentTarget.value,
                              )}
                            />
                          </AreaCell>
                          <AreaCell>
                            <Combobox
                              label="Output"
                              isInvalid={areaIssues(row.key).some((issue) => issue.path[1] === 'output')}
                              placeholder={row.key.trim() || 'same as name'}
                              value={row.output}
                              options={optionsFor(row)}
                              onChange={(value) => setRows(
                                index(),
                                'output',
                                value,
                              )}
                            />
                          </AreaCell>
                          <Button
                            renderAs="button"
                            layout="ghost"
                            size="md"
                            msIcon="delete"
                            title="Remove area"
                            onClick={() => removeRow(index())}
                          />
                        </AreaIdentity>
                        <AreaNumbers>
                          <For each={NUMBERS}>
                            {(number) => (
                              <NumberBox isInvalid={areaIssues(row.key).some((issue) => issue.path[1] === number.field)}>
                                {number.label}
                                <NumberInput
                                  aria-invalid={areaIssues(row.key).some((issue) => issue.path[1] === number.field)}
                                  type="number"
                                  inputmode="decimal"
                                  min={number.min}
                                  max={100}
                                  value={row[number.field]}
                                  onInput={(e) => setRows(
                                    index(),
                                    number.field,
                                    e.currentTarget.value,
                                  )}
                                />
                              </NumberBox>
                            )}
                          </For>
                        </AreaNumbers>
                        <Show when={undisplayed(row)}>
                          {(output) => (
                            <AreaNote>
                              {`No output named '${output()}' yet. The area shows the idle screen until something is displayed on it.`}
                            </AreaNote>
                          )}
                        </Show>
                        <For each={areaIssues(row.key)}>
                          {(issue) => (
                            <FieldError role="alert">
                              {describeIssue(
                                issue.path.slice(1),
                                issue.message,
                              )}
                            </FieldError>
                          )}
                        </For>
                      </AreaCard>
                    )}
                  </For>
                </AreaList>
              </Show>
              <Muted>
                Positions are a percentage of the display. An area without an output shows the output named like the area.
              </Muted>
            </Stack>
          </Card>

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
        </EditorMain>

        <PreviewPane>
          <SectionTitle>Preview</SectionTitle>
          <AreaPreview
            areas={preview()}
            selected={selected()}
            onSelect={setSelected}
          />
        </PreviewPane>
      </Editor>
    </Form>
  );
}
