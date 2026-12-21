export type Path = string[];

type Mapping = Record<string, unknown>;

const child = (
  parent: Mapping,
  key: string,
): Mapping => {
  const existing = parent[key];
  return typeof existing === 'object' && existing !== null && !Array.isArray(existing)
    ? { ...existing as Mapping }
    : {};
};

export function getPath(
  root: Mapping,
  path: Path,
): unknown {
  let current: unknown = root;
  for (const key of path) {
    if (typeof current !== 'object' || current === null) {
      return undefined;
    }
    current = (current as Mapping)[key];
  }
  return current;
}

// Immutable set; `undefined` removes the key so "unset" and "absent" are the same thing.
export function setPath(
  root: Mapping,
  path: Path,
  value: unknown,
): Mapping {
  const [
    head,
    ...rest
  ] = path;
  if (head === undefined) {
    return root;
  }
  const next = { ...root };
  if (rest.length === 0) {
    if (value === undefined) {
      delete next[head];
    } else {
      next[head] = value;
    }
    return next;
  }
  next[head] = setPath(
    child(
      root,
      head,
    ),
    rest,
    value,
  );
  return next;
}
