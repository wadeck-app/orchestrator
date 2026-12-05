import React from 'react';
import { FieldWrapper } from '@wadeck-app/dsl-ui';
import { TagChips } from './TagChips.js';
import { BOX_CLS, type TagField } from './tag-field.js';

/**
 * Label, then the bordered box holding the chips and the input (children). Leaving the whole field (focus goes outside
 * it) keeps what was typed as a tag: the form saves from the chips, so a draft left in the box would be lost silently.
 */
export function TagShell({ field, label, onLeave, children, below }: {
  field: TagField;
  label: string;
  onLeave?: () => void;
  children: React.ReactNode;
  below?: React.ReactNode;
}): React.ReactElement {
  return (
    <FieldWrapper label={label} id={field.inputId}>
      {() => (
        <div
          className="relative"
          onBlur={e => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              field.commitDraft();
              onLeave?.();
            }
          }}
        >
          {/* A click on the empty part of the box puts the caret in the input, like a text field. */}
          <div className={BOX_CLS} onClick={() => field.inputRef.current?.focus()}>
            <TagChips field={field} />
            {children}
          </div>
          {below}
        </div>
      )}
    </FieldWrapper>
  );
}
