import React from 'react';
import { X } from 'lucide-react';
import { CHIP_CLS, type TagField } from './tag-field.js';

const REMOVE_CLS = 'text-muted hover:text-content';

/** The committed tags as removable chips. */
export function TagChips({ field }: { field: TagField }): React.ReactElement {
  return (
    <>
      {field.value.map((tag, i) => (
        <span key={tag} className={CHIP_CLS} data-testid="tag-chip">
          {tag}
          {/* violations-suppress: react/no-raw-button compact chip remove button - Button component doesn't fit the chip pattern */}
          <button
            type="button"
            aria-label={`Remove tag ${tag}`}
            className={REMOVE_CLS}
            onClick={e => { e.stopPropagation(); field.removeAt(i); field.inputRef.current?.focus(); }}
          >
            <X size={12} aria-hidden="true" />
          </button>
        </span>
      ))}
    </>
  );
}
