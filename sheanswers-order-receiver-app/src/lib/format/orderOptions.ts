type SelectedOptionInput = {
  name?: unknown;
  label?: unknown;
  menuItemName?: unknown;
  quantity?: unknown;
  group?: unknown;
  notes?: unknown;
};

export function formatSelectedOrderOptions(input: unknown): string[] {
  if (!Array.isArray(input)) return [];

  return input
    .map((option: unknown) => {
      if (typeof option === 'string') {
        return option.trim();
      }

      if (!option || typeof option !== 'object') return '';

      const raw = option as SelectedOptionInput;
      const name = String(raw.name ?? raw.label ?? raw.menuItemName ?? '').trim();
      if (!name) return '';

      const quantity = Math.max(1, Number(raw.quantity) || 1);
      const group = typeof raw.group === 'string' ? raw.group.trim() : '';
      const notes = typeof raw.notes === 'string' ? raw.notes.trim() : '';
      const base = `${quantity}x ${name}`;
      const grouped = group ? `${group}: ${base}` : base;
      return notes ? `${grouped} (${notes})` : grouped;
    })
    .filter(Boolean);
}
