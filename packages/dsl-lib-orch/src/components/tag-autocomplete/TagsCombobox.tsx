import React, { useState } from 'react';
import { POPOVER_CLS, ROW_ACTIVE_CLS, ROW_CLS, TAG_INPUT_CLS, commonKeyDown, keepFocus, useTagField, type TagAutocompleteProps } from './tag-field.js';
import { Highlighted } from './Highlighted.js';
import { TagShell } from './TagShell.js';

const MAX_ROWS = 8;

/**
 * Variant 2, chips and dropdown combobox (GitHub / Linear labels): a fuzzy list with the matched letters highlighted and an
 * always-present last row that creates the typed text. Nothing is selected until the user arrows onto a row, so Enter
 * creates exactly what was typed.
 */
export function TagsCombobox(props: TagAutocompleteProps): React.ReactElement {
  const field = useTagField(props);
  const [open, setOpen] = useState(false);
  // -1: no row chosen, so Enter keeps the typed text.
  const [active, setActive] = useState(-1);

  const suggestions = field.ranked.slice(0, MAX_ROWS);
  const hasCreate = field.typed !== '' && !field.value.includes(field.typed);
  const rowCount = suggestions.length + (hasCreate ? 1 : 0);
  const isOpen = open && rowCount > 0;
  const createLabel = field.pool.includes(field.typed) ? 'Add' : 'Create';

  const pickRow = (index: number): void => {
    field.pick(index < suggestions.length ? suggestions[index].tag : field.typed);
    setActive(-1);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive(a => Math.min(a + 1, rowCount - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(a => Math.max(a - 1, -1));
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setActive(-1);
    } else if ((e.key === 'Enter' || e.key === 'Tab') && isOpen && active >= 0) {
      e.preventDefault();
      pickRow(active);
    } else {
      commonKeyDown(e, field);
    }
  };

  return (
    <TagShell
      field={field}
      label={props.label}
      onLeave={() => { setOpen(false); setActive(-1); }}
      below={isOpen && (
        <ul id={field.listboxId} role="listbox" aria-label="Tag suggestions" className={POPOVER_CLS}>
          {suggestions.map((s, i) => (
            <li
              key={s.tag}
              id={field.optionId(i)}
              role="option"
              aria-selected={active === i}
              className={`${ROW_CLS} ${active === i ? ROW_ACTIVE_CLS : 'hover:bg-muted-bg'}`}
              onMouseDown={keepFocus}
              onClick={() => pickRow(i)}
            >
              <Highlighted text={s.tag} matched={s.matched} />
              <span className="text-xs text-muted">{field.counts[s.tag]} {field.counts[s.tag] === 1 ? 'job' : 'jobs'}</span>
            </li>
          ))}
          {hasCreate && (
            <li
              id={field.optionId(suggestions.length)}
              role="option"
              aria-selected={active === suggestions.length}
              className={`${ROW_CLS} border-t border-border ${active === suggestions.length ? ROW_ACTIVE_CLS : 'hover:bg-muted-bg'}`}
              onMouseDown={keepFocus}
              onClick={() => pickRow(suggestions.length)}
            >
              <span>{createLabel} &ldquo;{field.typed}&rdquo;</span>
            </li>
          )}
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
        onChange={e => { field.changeDraft(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
    </TagShell>
  );
}
