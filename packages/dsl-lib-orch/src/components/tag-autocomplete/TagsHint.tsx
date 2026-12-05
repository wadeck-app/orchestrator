import React from 'react';
import { Plus } from 'lucide-react';
import { TAG_INPUT_CLS, commonKeyDown, keepFocus, useTagField, type TagAutocompleteProps } from './tag-field.js';
import { TagShell } from './TagShell.js';

const MAX_QUICK_ADD = 8;

const QUICK_ADD_CLS = 'inline-flex items-center gap-0.5 rounded border border-border px-2 py-0.5 text-xs text-content transition-colors hover:bg-muted-bg';

/**
 * Variant 3, "did you mean" hint line (Slack / Gmail, Jira quick-add): a plain chips input. Under it, one line says what Tab
 * would complete to, and existing tags are offered as quick-add buttons, filtered live and typo tolerant. The input never
 * changes by itself: Enter and comma keep what was typed.
 */
export function TagsHint(props: TagAutocompleteProps): React.ReactElement {
  const field = useTagField(props);
  const best = field.ranked[0];
  // An exact match needs no "did you mean": what is typed already is that tag.
  const hint = field.typed !== '' && best && best.kind !== 'exact' ? best.tag : '';
  // Without a query, the tags other jobs use most come first.
  const quick = (field.typed === '' ? [...field.ranked].sort((a, b) => (field.counts[b.tag] ?? 0) - (field.counts[a.tag] ?? 0) || a.tag.localeCompare(b.tag)) : field.ranked).slice(0, MAX_QUICK_ADD);
  const hintId = `${field.inputId}-hint`;

  return (
    <TagShell
      field={field}
      label={props.label}
      below={(
        <div className="mt-1.5 space-y-1.5">
          <p id={hintId} role="status" className="min-h-[1rem] text-xs text-muted">
            {hint !== '' && <>Press <kbd className="rounded border border-border px-1">Tab</kbd> for &ldquo;{hint}&rdquo; &middot; Enter keeps &ldquo;{field.typed}&rdquo;</>}
          </p>
          {quick.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Existing tags">
              {quick.map(s => (
                // violations-suppress: react/no-raw-button compact quick-add chip - Button component doesn't fit the chip pattern
                <button
                  key={s.tag}
                  type="button"
                  aria-label={`Add tag ${s.tag}`}
                  className={QUICK_ADD_CLS}
                  onMouseDown={keepFocus}
                  onClick={() => { field.pick(s.tag); field.inputRef.current?.focus(); }}
                >
                  <Plus size={12} aria-hidden="true" />
                  {s.tag}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    >
      {/* violations-suppress: react/no-raw-input chips input with combobox ARIA, caret and ghost handling - FieldText offers none of it */}
      <input
        ref={field.inputRef}
        id={field.inputId}
        type="text"
        aria-describedby={hintId}
        autoComplete="off"
        spellCheck={false}
        value={field.draft}
        placeholder={field.value.length === 0 ? props.placeholder : undefined}
        className={TAG_INPUT_CLS}
        onChange={e => field.changeDraft(e.target.value)}
        onKeyDown={e => {
          // Tab completes only while a hint is shown; otherwise it moves on, as everywhere.
          if (e.key === 'Tab' && !e.shiftKey && hint !== '') {
            e.preventDefault();
            field.changeDraft(hint);
            return;
          }
          commonKeyDown(e, field);
        }}
      />
    </TagShell>
  );
}
