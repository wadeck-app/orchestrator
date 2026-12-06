import React, { useEffect, useMemo, useState } from 'react';
import { FieldText, useAbTest, useRegisterAbTests } from '@wadeck-app/dsl-ui';
import { getApiBase } from '../runtime-config.js';
import { getErrorMessage, type Job } from '../types.js';
import type { TagAutocompleteProps } from './tag-autocomplete/tag-field.js';
import { TagsCombobox } from './tag-autocomplete/TagsCombobox.js';
import { TagsGhost } from './tag-autocomplete/TagsGhost.js';
import { TagsHint } from './tag-autocomplete/TagsHint.js';
import { TagsPalette } from './tag-autocomplete/TagsPalette.js';
import { TagsTypeahead } from './tag-autocomplete/TagsTypeahead.js';

const LABEL = 'Tags';
const PLACEHOLDER = 'scraper, daily, production';

/**
 * Tags of every job, one entry per job that carries the tag, from the daemon's `/api/jobs` (the same call the navbar stats
 * make, through the same api-base helper). `override` skips the request: a host or a test that already has the list.
 * A failed request is said, in the console and in `error`, and leaves the list empty: the field still works as a plain
 * tag input, it just has nothing to suggest.
 */
export function useExistingTags(override?: string[], enabled = true): { tags: string[]; error: string | null } {
  const [fetched, setFetched] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Not enabled: the plain field is shown, it has nothing to suggest, so it must not call the daemon or complain about it.
    if (override !== undefined || !enabled) {
      return;
    }
    let cancelled = false;
    const url = `${getApiBase()}/api/jobs`;
    fetch(url)
      .then(res => {
        if (!res.ok) {
          throw new Error(`GET ${url} answered ${res.status}`);
        }
        return res.json() as Promise<{ job: Job }[]>;
      })
      .then(all => {
        if (!cancelled) {
          setFetched(all.flatMap(item => item.job.tags ?? []));
        }
      })
      .catch((e: unknown) => {
        const reason = getErrorMessage(e);
        console.warn(`Tag suggestions unavailable: could not read the existing tags (${reason}). Is the daemon running? ("orch status")`);
        if (!cancelled) {
          setError(reason);
        }
      });
    return () => { cancelled = true; };
  }, [override, enabled]);

  return { tags: override ?? fetched, error: override === undefined && enabled ? error : null };
}

// @formatter:off
const VARIANTS = {
  baseline:  { label: 'Plain',     hint: 'The current field: comma-separated text, no suggestions.' },
  ghost:     { label: 'Ghost',     hint: 'Chips, and the best prefix match in grey after the cursor: Tab or Right-arrow accepts, Enter keeps what you typed.' },
  combobox:  { label: 'Combobox',  hint: 'Chips and a fuzzy dropdown with highlighted letters; the last row creates the typed text.' },
  hint:      { label: 'Hint line', hint: 'Plain chips input, a "Press Tab for ..." line and clickable existing-tag buttons under it.' },
  palette:   { label: 'Palette',   hint: 'Popover listing all tags with usage counts and a "+ New tag" row on top; pick several without closing.' },
  typeahead: { label: 'Typeahead', hint: 'Ghost text plus ranked suggestions, and a "new" badge while the text matches no existing tag.' },
} as const;
// @formatter:on

const VARIANT_VIEWS: Record<Exclude<keyof typeof VARIANTS, 'baseline'>, (props: TagAutocompleteProps) => React.ReactElement> = {
  ghost: TagsGhost,
  combobox: TagsCombobox,
  hint: TagsHint,
  palette: TagsPalette,
  typeahead: TagsTypeahead,
};

const parseTags = (text: string): string[] => text.split(',').map(t => t.trim()).filter(Boolean);

export interface TagsFieldProps {
  /** The stored text: tags separated by commas, as the form keeps it. */
  value: string;
  onChange: (text: string) => void;
  /** Tags to suggest, one entry per job that carries it. Default: read from the daemon. */
  existingTags?: string[];
}

/**
 * The job form's Tags field. The variant is chosen at run time with the A/B dock (`ab.job-tags-autocomplete`); `baseline`
 * is the plain text field the form had. All variants read and write the same comma-separated text, so the saved value does
 * not depend on the variant.
 */
export function TagsField({ value, onChange, existingTags }: TagsFieldProps): React.ReactElement {
  const test = useAbTest({ id: 'job-tags-autocomplete', label: 'Tags autocomplete', initial: 'combobox', options: VARIANTS });
  useRegisterAbTests([test]);
  const { tags: existing, error } = useExistingTags(existingTags, test.value !== 'baseline');
  const chips = useMemo(() => parseTags(value), [value]);

  const note = error !== null && (
    <p className="mt-1 text-xs text-muted">Tag suggestions unavailable: {error}. Tags can still be typed.</p>
  );

  if (test.value === 'baseline') {
    return <FieldText label="Tags (comma-separated)" value={value} onChange={onChange} placeholder={PLACEHOLDER} />;
  }
  const Variant = VARIANT_VIEWS[test.value];
  return (
    <div>
      <Variant existing={existing} value={chips} onChange={next => onChange(next.join(', '))} label={LABEL} placeholder={PLACEHOLDER} />
      {note}
    </div>
  );
}
