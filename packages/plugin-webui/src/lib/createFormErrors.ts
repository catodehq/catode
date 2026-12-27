import { createSignal } from 'solid-js';
import {
  ApiError,
  describeError,
} from '@/api/client';
import type { ApiIssue } from '@/api/types';

type Options<F extends string> = {
  // Fields the API names the same way in a request body.
  fields?: readonly F[];
  // Other places the API reports a field under, as `<in>.<first path segment>`.
  paths?: Readonly<Record<string, F>>;
  // Error codes that are about one field.
  codes?: Readonly<Record<string, F>>;
};

export type FieldIssue = {
  // Where inside the field, for a field that holds a structure (`['left', 'width']`).
  path: string[];
  message: string;
};

export type FormErrors<F extends string> = {
  of: (field: F) => string | undefined;
  issues: (field: F) => FieldIssue[];
  form: () => string | null;
  set: (field: F, message: string, path?: string[]) => void;
  clear: () => void;
  fail: (error: unknown) => void;
};

export const describeIssue = (
  path: string[],
  message: string,
): string => (path.length > 0 ? `${path.join('.')}: ${message}` : message);

/** An issue's path from the form's fields on: a PATCH that is validated by its command reports under `patch.<field>`. */
export const fieldPath = (issue: ApiIssue): string[] => (issue.path[0] === 'patch' ? issue.path.slice(1) : issue.path);

// Sends each error to the field it is about; what belongs to no field stays with the form.
export function createFormErrors<F extends string>(options: Options<F> = {}): FormErrors<F> {
  const [
    byField,
    setByField,
  ] = createSignal<Partial<Record<F, FieldIssue[]>>>({});
  const [
    form,
    setForm,
  ] = createSignal<string | null>(null);

  const issues = (field: F): FieldIssue[] => byField()[field] ?? [];

  const add = (
    field: F,
    message: string,
    path: string[] = [],
  ): void => {
    setByField((current) => ({
      ...current,
      [field]: [
        ...current[field] ?? [],
        {
          path,
          message,
        },
      ],
    }));
  };

  const locate = (issue: ApiIssue): {
    field: F;
    rest: string[];
  } | undefined => {
    const [
      head,
      ...rest
    ] = fieldPath(issue);
    if (head === undefined) {
      return undefined;
    }
    const mapped = options.paths?.[`${issue.in}.${head}`];
    if (mapped !== undefined) {
      return {
        field: mapped,
        rest,
      };
    }
    const field = options.fields?.find((candidate) => candidate === head);
    return issue.in === 'body' && field !== undefined
      ? {
          field,
          rest,
        }
      : undefined;
  };

  const fail = (error: unknown): void => {
    if (!(error instanceof ApiError)) {
      setForm(describeError(error));
      return;
    }
    if (error.issues.length === 0) {
      const field = options.codes?.[error.code];
      if (field === undefined) {
        setForm(error.message);
      } else {
        add(
          field,
          error.message,
        );
      }
      return;
    }
    const unplaced: string[] = [];
    for (const issue of error.issues) {
      const located = locate(issue);
      if (located === undefined) {
        unplaced.push(describeIssue(
          issue.path,
          issue.message,
        ));
      } else {
        add(
          located.field,
          issue.message,
          located.rest,
        );
      }
    }
    if (unplaced.length > 0) {
      setForm(unplaced.join('; '));
    }
  };

  return {
    of: (field) => {
      const found = issues(field);
      return found.length === 0
        ? undefined
        : found.map((issue) => describeIssue(
            issue.path,
            issue.message,
          )).join('; ');
    },
    issues,
    form,
    set: add,
    clear: () => {
      setByField({});
      setForm(null);
    },
    fail,
  };
}
