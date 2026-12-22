import {
  createSignal,
  For,
  Show,
} from 'solid-js';
import type { JSX } from 'solid-js';
import { createStore } from 'solid-js/store';
import { describeError } from '@/api/client';
import type {
  Layout,
  LayoutInput,
} from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Field } from '@/components/ui/Field';
import {
  Actions,
  Fields,
  Form,
  Row,
  SectionTitle,
  Stack,
} from '@/components/ui/flow';
import { AreaPreview } from '@/routes/layouts/AreaPreview';
import { twc } from '@/styles/twc';

const AreaGrid = twc(
  'div',
  `
    grid
    grid-cols-[1fr_5rem_5rem_5rem_5rem_1fr_auto]
    items-end
    gap-2
  `,
);

const AreaHeading = twc(
  'span',
  `
    text-xs
    text-ctp-subtext0
  `,
);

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
      error: string; };

function buildAreas(rows: AreaRow[]): Built {
  const areas: NonNullable<LayoutInput['areas']> = {};
  for (const row of rows) {
    const key = row.key.trim();
    if (key === '') {
      return {
        ok: false,
        error: 'Every area needs a name',
      };
    }
    if (key in areas) {
      return {
        ok: false,
        error: `Area '${key}' is listed twice`,
      };
    }
    const numbers = [
      row.x,
      row.y,
      row.width,
      row.height,
    ].map(Number);
    if (numbers.some((n) => Number.isNaN(n))) {
      return {
        ok: false,
        error: `Area '${key}' has a non-numeric position or size`,
      };
    }
    const [
      x,
      y,
      width,
      height,
    ] = numbers as [number, number, number, number];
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
  const [
    error,
    setError,
  ] = createSignal<string | null>(null);
  const [
    busy,
    setBusy,
  ] = createSignal(false);

  const preview = () => rows.map((row) => ({
    key: row.key || '?',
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
    setError(null);
    const orderValue = Number(order());
    if (Number.isNaN(orderValue)) {
      setError('Order must be a number');
      return;
    }
    const built = buildAreas(rows);
    if (!built.ok) {
      setError(built.error);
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
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form onSubmit={submit}>
      <Fields>
        <Field
          label="Name"
          placeholder="split"
          value={name()}
          disabled={props.nameDisabled ?? false}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <Field
          label="Stacking order (higher paints on top)"
          type="number"
          value={order()}
          onInput={(e) => setOrder(e.currentTarget.value)}
        />
      </Fields>
      <Checkbox
        label="Visible"
        checked={visible()}
        onChange={setVisible}
      />

      <Stack>
        <SectionTitle>Areas</SectionTitle>
        <AreaPreview areas={preview()} />
        <Show when={rows.length > 0}>
          <AreaGrid>
            <AreaHeading>Area</AreaHeading>
            <AreaHeading>X %</AreaHeading>
            <AreaHeading>Y %</AreaHeading>
            <AreaHeading>W %</AreaHeading>
            <AreaHeading>H %</AreaHeading>
            <AreaHeading>Output (defaults to the area name)</AreaHeading>
            <span />
            <For each={rows}>
              {(
                row,
                index,
              ) => (
                <>
                  <Field
                    label=""
                    placeholder="left"
                    value={row.key}
                    onInput={(e) => setRows(
                      index(),
                      'key',
                      e.currentTarget.value,
                    )}
                  />
                  <Field
                    label=""
                    type="number"
                    min={0}
                    max={100}
                    value={row.x}
                    onInput={(e) => setRows(
                      index(),
                      'x',
                      e.currentTarget.value,
                    )}
                  />
                  <Field
                    label=""
                    type="number"
                    min={0}
                    max={100}
                    value={row.y}
                    onInput={(e) => setRows(
                      index(),
                      'y',
                      e.currentTarget.value,
                    )}
                  />
                  <Field
                    label=""
                    type="number"
                    min={1}
                    max={100}
                    value={row.width}
                    onInput={(e) => setRows(
                      index(),
                      'width',
                      e.currentTarget.value,
                    )}
                  />
                  <Field
                    label=""
                    type="number"
                    min={1}
                    max={100}
                    value={row.height}
                    onInput={(e) => setRows(
                      index(),
                      'height',
                      e.currentTarget.value,
                    )}
                  />
                  <Field
                    label=""
                    placeholder={row.key || 'output'}
                    value={row.output}
                    onInput={(e) => setRows(
                      index(),
                      'output',
                      e.currentTarget.value,
                    )}
                  />
                  <Button
                    renderAs="button"
                    layout="ghost"
                    size="md"
                    msIcon="delete"
                    title="Remove area"
                    onClick={() => removeRow(index())}
                  />
                </>
              )}
            </For>
          </AreaGrid>
        </Show>
        <Actions>
          <Button
            renderAs="button"
            layout="secondary"
            size="md"
            label="Add area"
            msIcon="add"
            onClick={addRow}
          />
        </Actions>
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
          status={busy() ? 'processing' : undefined}
          isDisabled={busy()}
        />
      </Row>
    </Form>
  );
}
