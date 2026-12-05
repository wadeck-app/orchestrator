import React, { useState } from 'react';
import { TAG_INPUT_CLS, type TagField } from './tag-field.js';

// Same box and font as the input, so the suffix lands right after the caret.
const GHOST_CLS = 'pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre py-0.5 text-sm';

interface GhostInputProps {
  field: TagField;
  /** The completion to show after the typed text; empty shows none. */
  suffix: string;
  placeholder?: string;
  /** Tab or Right-arrow with the caret at the end of the text, while a completion is shown. */
  onAccept: () => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onTextChange?: (text: string) => void;
  aria?: React.InputHTMLAttributes<HTMLInputElement>;
}

/**
 * The tag input with a grey completion drawn after the typed text (shell / Smart Compose style). The completion is a
 * decoration: it is not in the input's value, so Enter and comma still keep exactly what was typed.
 */
export function GhostInput({ field, suffix, placeholder, onAccept, onKeyDown, onTextChange, aria }: GhostInputProps): React.ReactElement {
  const [atEnd, setAtEnd] = useState(true);
  // Only a completion that continues the text as typed (no stray spaces) and sits at the caret.
  const shown = suffix !== '' && atEnd && field.draft === field.typed;
  return (
    <div className="relative min-w-[8rem] flex-1">
      {/* violations-suppress: react/no-raw-input chips input with combobox ARIA, caret and ghost handling - FieldText offers none of it */}
      <input
        {...aria}
        ref={field.inputRef}
        id={field.inputId}
        type="text"
        value={field.draft}
        placeholder={field.value.length === 0 ? placeholder : undefined}
        autoComplete="off"
        spellCheck={false}
        className={`${TAG_INPUT_CLS} w-full`}
        onChange={e => { field.changeDraft(e.target.value); onTextChange?.(e.target.value); }}
        onSelect={e => {
          const el = e.currentTarget;
          setAtEnd(el.selectionStart === el.value.length && el.selectionEnd === el.value.length);
        }}
        onKeyDown={e => {
          if (shown && !e.shiftKey && (e.key === 'Tab' || e.key === 'ArrowRight')) {
            e.preventDefault();
            onAccept();
            return;
          }
          onKeyDown(e);
        }}
      />
      {shown && (
        <div aria-hidden="true" className={GHOST_CLS} data-testid="tag-ghost">
          <span className="invisible">{field.draft}</span>
          <span className="text-muted">{suffix}</span>
        </div>
      )}
    </div>
  );
}
