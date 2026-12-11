import { useCallback, useState } from 'react';

export interface JobSelection {
  selected: Set<string>;
  toggle: (id: string) => void;
  /** Selects every id, or (when they all are already) deselects them. */
  toggleAll: (ids: string[], allSelected: boolean) => void;
  clear: () => void;
}

/** The selected job ids: one set drives both views and the floating bulk bar. */
export function useJobSelection(): JobSelection {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const toggle = (id: string): void => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleAll = (ids: string[], allSelected: boolean): void => {
    setSelected(prev => {
      const next = new Set(prev);
      for (const id of ids) {
        if (allSelected) { next.delete(id); } else { next.add(id); }
      }
      return next;
    });
  };

  const clear = useCallback((): void => setSelected(new Set()), []);

  return { selected, toggle, toggleAll, clear };
}
