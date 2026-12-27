import { css as cssLanguage } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { yaml } from '@codemirror/lang-yaml';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { placeholder } from '@codemirror/view';
import {
  basicSetup,
  EditorView,
} from 'codemirror';
import {
  createCodeMirror,
  createEditorControlledValue,
} from 'solid-codemirror';
import type { JSX } from 'solid-js';
import { FieldFrame } from '@/components/ui/FieldFrame';
import type { FieldFrameProps } from '@/components/ui/FieldFrame';
import { twc } from '@/styles/twc';

const Editor = twc(
  'div',
  `
    rounded-md
  `,
  {
    variants: {
      isInvalid: {
        true: `
          outline-2
          outline-danger
          [--focus-outline:var(--color-danger)]
        `,
      },
    },
  },
);

const LANGUAGE = {
  js: javascript,
  css: cssLanguage,
  json,
  yaml,
};

// `&.cm-editor` selector outranks oneDark's own `&` / `.cm-gutters` rules so
// our background wins regardless of theme registration order.
const appearance = EditorView.theme({
  '&.cm-editor': {
    // Definite height (not min/max) is required for `resize: vertical` to work.
    height: '12rem',
    minHeight: '6rem',
    resize: 'vertical',
    overflow: 'hidden',
    borderRadius: '0.375rem',
    fontSize: '0.8125rem',
    backgroundColor: 'var(--color-raised)',
  },
  '&.cm-editor.cm-focused': {
    outline: '2px solid var(--focus-outline, var(--color-accent))',
    outlineOffset: '0',
  },
  '&.cm-editor .cm-gutters': {
    backgroundColor: 'var(--color-raised)',
    border: 'none',
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  },
});

export type CodeLang = keyof typeof LANGUAGE;

export function CodeField(props: FieldFrameProps & {
  lang: CodeLang;
  value: string;
  readOnly?: boolean;
  placeholder?: string | undefined;
  onChange?: (value: string) => void;
}): JSX.Element {
  const {
    editorView,
    ref,
    createExtension,
  } = createCodeMirror({
    value: props.value,
    onValueChange: (value) => props.onChange?.(value),
  });
  createEditorControlledValue(
    editorView,
    () => props.value,
  );
  createExtension(basicSetup);
  createExtension(oneDark);
  createExtension(appearance);
  createExtension(LANGUAGE[props.lang]());
  createExtension(() => (props.placeholder === undefined ? [] : placeholder(props.placeholder)));
  createExtension(() => (props.readOnly
    ? [
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
      ]
    : []));

  return (
    <FieldFrame
      label={props.label}
      help={props.help}
      error={props.error}
      isGroup
    >
      <Editor
        ref={ref}
        isInvalid={props.error !== undefined}
      />
    </FieldFrame>
  );
}
