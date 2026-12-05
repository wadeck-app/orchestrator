import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { rankTags } from './rank-tags.js';
import { POPOVER_CLS, ROW_ACTIVE_CLS, ROW_CLS, TAG_INPUT_CLS, commonKeyDown, keepFocus, useTagField, type TagAutocompleteProps } from './tag-field.js';
import { Highlighted } from './Highlighted.js';
import { TagShell } from './TagShell.js';

/**
 * Variant 4, command-palette popover (Notion multi-select, Raycast): every existing tag with its usage count, fuzzy
 * scored. The first row, "+ New tag", shows exactly what Enter will create. Rows toggle a tag and the popover stays open,
 * so several tags can be picked in a row. Arrowing onto a tag is what makes Enter pick it.
 */
export function TagsPalette(props: TagAutocompleteProps): React.ReactElement {
  const field = useTagField(props);
  const [open, setOpen] = useState(false);
  // null: the user has not moved, so the default row (New tag when something is typed) is the one Enter would use.
  const [chosen, setChosen] = useState<number | null>(null);

  // Chosen tags stay in the list, ticked: picking one again removes it.
  const rows = useMemo(() => rankTags(field.typed, field.pool, { counts: field.counts }), [field.typed, field.pool, field.counts]);
  const hasNew = field.typed !== '' && !field.value.includes(field.typed);
  const rowCount = rows.length + (hasNew ? 1 : 0);
  const isOpen = open && rowCount > 0;
  const active = chosen ?? (hasNew ? 0 : -1);
  const tagAt = (index: number): string => rows[index - (hasNew ? 1 : 0)].tag;

  const toggle = (tag: string): void => {
    const at = field.value.indexOf(tag);
    if (at >= 0) {
      field.removeAt(at);
    } else {
      field.add(tag);
    }
  };

  const activate = (index: number): void => {
    if (hasNew && index === 0) {
      field.pick(field.typed);
    } else {
      toggle(tagAt(index));
      // Ready for the next pick: the list is whole again, still open.
      field.changeDraft('');
    }
    setChosen(null);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setChosen(Math.min(active + 1, rowCount - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setChosen(Math.max(active - 1, hasNew ? 0 : -1));
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if ((e.key === 'Enter' || e.key === 'Tab') && isOpen && chosen !== null && chosen >= 0) {
      e.preventDefault();
      activate(chosen);
    } else {
      commonKeyDown(e, field);
    }
  };

  const listRow = (index: number, content: React.ReactNode, extra = ''): React.ReactElement => (
    <li
      key={index}
      id={field.optionId(index)}
      role="option"
      aria-selected={active === index}
      className={`${ROW_CLS} ${extra} ${active === index ? ROW_ACTIVE_CLS : 'hover:bg-muted-bg'}`}
      onMouseDown={keepFocus}
      onClick={() => activate(index)}
    >
      {content}
    </li>
  );

  return (
    <TagShell
      field={field}
      label={props.label}
      onLeave={() => { setOpen(false); setChosen(null); }}
      below={isOpen && (
        <ul id={field.listboxId} role="listbox" aria-label="All tags" aria-multiselectable="true" className={POPOVER_CLS}>
          {hasNew && listRow(0, (
            <>
              <span>+ New tag &ldquo;{field.typed}&rdquo;</span>
              <kbd className="rounded border border-border px-1 text-xs text-muted">Enter</kbd>
            </>
          ), 'border-b border-border')}
          {rows.map((r, i) => {
            const index = i + (hasNew ? 1 : 0);
            const selected = field.value.includes(r.tag);
            return listRow(index, (
              <>
                <span className="flex items-center gap-2">
                  <span className="inline-flex w-3.5 justify-center text-primary">{selected && <Check size={14} aria-label="selected" />}</span>
                  <Highlighted text={r.tag} matched={r.matched} />
                </span>
                <span className="text-xs text-muted">{field.counts[r.tag]}</span>
              </>
            ));
          })}
        </ul>
      )}
    >
      {/* violations-suppress: react/no-raw-input chips input with combobox ARIA, caret and ghost handling - FieldText offers none of it */}
      <input
        ref={field.inputRef}
        id={field.inputId}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isOpen}
        aria-controls={isOpen ? field.listboxId : undefined}
        aria-activedescendant={isOpen && active >= 0 ? field.optionId(active) : undefined}
        autoComplete="off"
        spellCheck={false}
        value={field.draft}
        placeholder={field.value.length === 0 ? props.placeholder : undefined}
        className={TAG_INPUT_CLS}
        onChange={e => { field.changeDraft(e.target.value); setOpen(true); setChosen(null); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
    </TagShell>
  );
}
