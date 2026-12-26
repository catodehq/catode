export type ComboboxOption = {
  value: string;
  label?: string | undefined;
  note?: string | undefined;
  group?: string | undefined;
};

export function filterOptions(
  options: readonly ComboboxOption[],
  query: string,
): ComboboxOption[] {
  const term = query.trim().toLowerCase();
  if (term === '') {
    return [...options];
  }
  return options.filter((option) => option.value.toLowerCase().includes(term)
    || (option.label ?? '').toLowerCase().includes(term));
}
