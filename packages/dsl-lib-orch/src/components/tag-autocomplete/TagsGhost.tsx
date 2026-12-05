import React from 'react';
import { GhostInput } from './GhostInput.js';
import { ghostSuffix } from './rank-tags.js';
import { commonKeyDown, useTagField, type TagAutocompleteProps } from './tag-field.js';
import { TagShell } from './TagShell.js';

/**
 * Variant 1, inline ghost text (shell, IDE, Gmail Smart Compose): the best prefix match is drawn in grey after the cursor.
 * Tab or Right-arrow puts it in the text; Enter or comma keeps exactly what was typed.
 */
export function TagsGhost(props: TagAutocompleteProps): React.ReactElement {
  const field = useTagField(props);
  const suffix = ghostSuffix(field.typed, field.ranked);
  const best = field.ranked[0];
  return (
    <TagShell field={field} label={props.label}>
      <GhostInput
        field={field}
        suffix={suffix}
        placeholder={props.placeholder}
        onAccept={() => field.changeDraft(best.tag)}
        onKeyDown={e => { commonKeyDown(e, field); }}
        aria={{
          role: 'combobox',
          'aria-autocomplete': 'inline',
          'aria-expanded': false,
          'aria-describedby': `${field.inputId}-hint`,
        }}
      />
      {/* Heard by a screen reader as the completion appears; nothing is inserted until the user accepts it. */}
      <span id={`${field.inputId}-hint`} className="sr-only" aria-live="polite">
        {suffix !== '' ? `Press Tab to complete to ${best.tag}. Press Enter to keep ${field.typed}.` : ''}
      </span>
    </TagShell>
  );
}
