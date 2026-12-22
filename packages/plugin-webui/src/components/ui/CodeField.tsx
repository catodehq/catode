import { css as cssLanguage } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { yaml } from '@codemirror/lang-yaml';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import {
  basicSetup,
  EditorView,
} from 'codemirror';
import {
  createCodeMirror,
  createEditorControlledValue,
} from 'solid-codemirror';
import type { JSX } from 'solid-js';
import { twc } from '@/styles/twc';

const Wrapper = twc(
  'div',
  'flex flex-col gap-1.5 text-sm text-slate-300',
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
    border: '1px solid #5b6078',
    fontSize: '0.8125rem',
    backgroundColor: 'var(--color-ctp-surface0, #1e293b)',
  },
  '&.cm-editor.cm-focused': {
    outline: '2px solid var(--color-ctp-sapphire)',
    outlineOffset: '0',
  },
  '&.cm-editor .cm-gutters': {
    backgroundColor: 'var(--color-ctp-crust, #1e293b)',
    border: 'none',
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  },
});

export type CodeLang = keyof typeof LANGUAGE;

export function CodeField(props: {
  label: string;
  lang: CodeLang;
  value: string;
  readOnly?: boolean;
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
  createExtension(() => (props.readOnly
    ? [
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
      ]
    : []));

  return (
    <Wrapper>
      <span>{props.label}</span>
      <div ref={ref} />
    </Wrapper>
  );
}
