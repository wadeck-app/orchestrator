import React, { useEffect, useMemo, useState } from 'react';
import { Text, VerticalStack } from '@wadeck-app/dsl-ui';
import { getApiBase } from '../runtime-config.js';
import { getErrorMessage, type Job } from '../types.js';
import { TagsCombobox } from './forks/TagsCombobox.js';

const LABEL = 'Tags';
const PLACEHOLDER = 'scraper, daily, production';

/**
 * Tags of every job, one entry per job that carries the tag, from the daemon's `/api/jobs` (the same call the navbar stats
 * make, through the same api-base helper). `override` skips the request: a host or a test that already has the list.
 * A failed request is said, in the console and in `error`, and leaves the list empty: the field still works as a plain
 * tag input, it just has nothing to suggest.
 */
export function useExistingTags(override?: string[]): { tags: string[]; error: string | null } {
  const [fetched, setFetched] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (override !== undefined) {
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
  }, [override]);

  return { tags: override ?? fetched, error: override === undefined ? error : null };
}

// The usage count of a suggestion, as the form words it.
const jobCount = (count: number): string => `${count} ${count === 1 ? 'job' : 'jobs'}`;

const parseTags = (text: string): string[] => text.split(',').map(t => t.trim()).filter(Boolean);

export interface TagsFieldProps {
  /** The stored text: tags separated by commas, as the form keeps it. */
  value: string;
  onChange: (text: string) => void;
  /** Tags to suggest, one entry per job that carries it. Default: read from the daemon. */
  existingTags?: string[];
}

/**
 * The job form's Tags field: the existing tags of the daemon feed the combobox, which reads and writes the comma-separated
 * text the form keeps.
 */
export function TagsField({ value, onChange, existingTags }: TagsFieldProps): React.ReactElement {
  const { tags: existing, error } = useExistingTags(existingTags);
  const chips = useMemo(() => parseTags(value), [value]);

  return (
    <VerticalStack gap="gap-1">
      <TagsCombobox suggestions={existing} value={chips} onChange={next => onChange(next.join(', '))} label={LABEL} placeholder={PLACEHOLDER} countLabel={jobCount} />
      {error !== null && <Text tone="muted" size="xs" text={`Tag suggestions unavailable: ${error}. Tags can still be typed.`} />}
    </VerticalStack>
  );
}
