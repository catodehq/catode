export {
  isTimeoutError,
  runWithTimeout,
} from './runWithTimeout';

export function countOf(
  count: number,
  noun: string,
): string {
  return `${String(count)} ${noun}${count === 1 ? '' : 's'}`;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object'
    && value !== null
    && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype
  );
}

export function describeValue(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  return typeof value;
}

type SchemaIssue = {
  message: string;
  code?: string | undefined;
  issues?: readonly { message: string }[] | undefined;
};

type SchemaIssues = { issues: readonly (SchemaIssue & { path: readonly PropertyKey[] })[] };

const MISSING = /^Invalid input: expected .+, received undefined$/;

// Two of Zod's messages say little to the person who made the request: a record key that fails its schema is
// "Invalid key in record" (what the key's schema said is inside), and a required field that is not there is
// "Invalid input: expected string, received undefined".
export function issueMessage(issue: SchemaIssue): string {
  if (issue.code === 'invalid_key' && issue.issues !== undefined && issue.issues.length > 0) {
    return issue.issues.map((inner) => inner.message).join('; ');
  }
  return issue.code === 'invalid_type' && MISSING.test(issue.message) ? 'Required' : issue.message;
}

// One line per failed schema, e.g. "url: Invalid URL; areas.a.width: Too big".
export function describeIssues({ issues }: SchemaIssues): string {
  return issues
    .map((issue) => (issue.path.length > 0 ? `${issue.path.map(String).join('.')}: ${issueMessage(issue)}` : issueMessage(issue)))
    .join('; ');
}
