import React, { useState } from 'react';
import { GhostInput } from './GhostInput.js';
import { ghostSuffix } from './rank-tags.js';
import { POPOVER_CLS, ROW_ACTIVE_CLS, ROW_CLS, commonKeyDown, keepFocus, useTagField, type TagAutocompleteProps } from './tag-field.js';
import { Highlighted } from './Highlighted.js';
import { TagShell } from './TagShell.js';

const MAX_ROWS = 6;

/**
 * Variant 5, typeahead with an explicit "new" indicator (Google-search style): ranked suggestions, the best prefix match as
 * grey ghost text, and a badge on the input that says `new` while the typed text matches no existing tag, so creating a tag
 * is never an accident. Enter and comma keep what was typed; only an arrowed-onto row or Tab on the ghost takes a suggestion.
 */
export function TagsTypeahead(props: TagAutocompleteProps): React.ReactElement {
  const field = useTagField(props);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const rows = field.typed === '' ? [] : field.ranked.slice(0, MAX_ROWS);
  const isOpen = open && rows.length > 0;
  const suffix = active >= 0 ? '' : ghostSuffix(field.typed, field.ranked);
  const lowerTyped = field.typed.toLowerCase();
  const matchesExisting = field.pool.some(t => t.toLowerCase() === lowerTyped);
  // Nothing to say about text that is already a chip: Enter would add nothing.
  const badge = field.typed === '' || field.value.includes(field.typed) ? '' : matchesExisting ? 'existing' : 'new';
  const badgeId = `${field.inputId}-badge`;

  const pickRow = (index: number): void => {
    field.pick(rows[index].tag);
    setActive(-1);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive(a => Math.min(a + 1, rows.length - 1));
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
          {rows.map((s, i) => (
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
            </li>
          ))}
        </ul>
      )}
    >
      <GhostInput
        field={field}
        suffix={suffix}
        placeholder={props.placeholder}
        onAccept={() => field.changeDraft(rows[0].tag)}
        onKeyDown={onKeyDown}
        onTextChange={() => { setOpen(true); setActive(-1); }}
        aria={{
          role: 'combobox',
          'aria-autocomplete': 'both',
          'aria-expanded': isOpen,
          'aria-controls': isOpen ? field.listboxId : undefined,
          'aria-activedescendant': isOpen && active >= 0 ? field.optionId(active) : undefined,
          'aria-describedby': badge !== '' ? badgeId : undefined,
          onFocus: () => setOpen(true),
        }}
      />
      {badge !== '' && (
        <span
          id={badgeId}
          data-testid="tag-badge"
          title={badge === 'new' ? 'No existing tag matches: Enter creates a new tag' : 'This tag already exists'}
          className={`rounded border px-1.5 text-xs ${badge === 'new' ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted'}`}
        >
          {badge}
        </span>
      )}
    </TagShell>
  );
}
