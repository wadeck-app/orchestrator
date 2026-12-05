import React, { useCallback, useId, useMemo, useRef, useState } from 'react';
import { rankTags, tagCounts, uniqueTags, type RankedTag } from './rank-tags.js';

/**
 * The props every tag autocomplete variant takes, so they are interchangeable behind the A/B switcher.
 *
 * `existing` is the tags of all jobs, one entry per job that carries the tag (repeats are the usage counts).
 */
export interface TagAutocompleteProps {
  existing: string[];
  value: string[];
  onChange: (next: string[]) => void;
  id?: string;
  label: string;
  placeholder?: string;
}

export interface TagField {
  inputId: string;
  listboxId: string;
  optionId: (index: number) => string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  value: string[];
  draft: string;
  /** The draft as it would be stored: trimmed. */
  typed: string;
  /** Every distinct existing tag. */
  pool: string[];
  counts: Record<string, number>;
  /** Existing tags matching the draft, best first, without the tags already chosen. */
  ranked: RankedTag[];
  /** Text change from the input: a comma commits what precedes it (paste included). */
  changeDraft: (text: string) => void;
  /** Adds the text (comma-separated allowed) as tags; blanks and duplicates are skipped. Never rewrites the text. */
  add: (raw: string) => void;
  /** Adds the draft, exactly as typed, and clears it. */
  commitDraft: () => void;
  /** Adds the text as a tag (a suggestion the user chose, or the typed text) and clears the draft. */
  pick: (raw: string) => void;
  removeAt: (index: number) => void;
  /** Backspace in an empty draft removes the last chip. Returns true when it did. */
  backspace: () => boolean;
}

export function useTagField({ existing, value, onChange, id }: TagAutocompleteProps): TagField {
  const uid = useId();
  const inputId = id ?? `${uid}-tags`;
  const listboxId = `${inputId}-listbox`;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState('');
  const counts = useMemo(() => tagCounts(existing), [existing]);
  const pool = useMemo(() => uniqueTags(existing), [existing]);
  const typed = draft.trim();
  const ranked = useMemo(() => rankTags(typed, pool, { counts, exclude: value }), [typed, pool, counts, value]);

  const add = useCallback((raw: string): void => {
    const next = [...value];
    for (const part of raw.split(',')) {
      const tag = part.trim();
      if (tag !== '' && !next.includes(tag)) {
        next.push(tag);
      }
    }
    if (next.length !== value.length) {
      onChange(next);
    }
  }, [value, onChange]);

  const changeDraft = useCallback((text: string): void => {
    if (!text.includes(',')) {
      setDraft(text);
      return;
    }
    const parts = text.split(',');
    add(parts.slice(0, -1).join(','));
    setDraft(parts[parts.length - 1].replace(/^\s+/, ''));
  }, [add]);

  const commitDraft = useCallback((): void => {
    add(draft);
    setDraft('');
  }, [add, draft]);

  const pick = useCallback((raw: string): void => {
    add(raw);
    setDraft('');
  }, [add]);

  const removeAt = useCallback((index: number): void => {
    onChange(value.filter((_, i) => i !== index));
  }, [value, onChange]);

  const backspace = useCallback((): boolean => {
    if (draft !== '' || value.length === 0) {
      return false;
    }
    onChange(value.slice(0, -1));
    return true;
  }, [draft, value, onChange]);

  return {
    inputId, listboxId, optionId: i => `${inputId}-opt-${i}`, inputRef, value, draft, typed, pool, counts, ranked,
    changeDraft, add, commitDraft, pick, removeAt, backspace,
  };
}

// @formatter:off
export const TAG_INPUT_CLS   = 'min-w-[8rem] flex-1 bg-transparent py-0.5 text-sm text-content placeholder:text-muted focus:outline-none';
export const BOX_CLS              = 'mt-1 flex flex-wrap items-center gap-1.5 rounded border border-border bg-surface px-2 py-1.5 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary';
export const CHIP_CLS             = 'inline-flex items-center gap-1 rounded bg-muted-bg px-2 py-0.5 text-xs text-content';
export const ROW_CLS         = 'flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-sm text-content';
export const ROW_ACTIVE_CLS  = 'bg-primary/10';
export const POPOVER_CLS     = 'absolute left-0 right-0 z-20 mt-1 max-h-60 overflow-auto rounded border border-border bg-surface py-1 shadow-lg';
// @formatter:on

/**
 * Keys every variant shares. Backspace in an empty draft removes the last chip; Enter with a draft keeps exactly what was
 * typed (and does not submit the form). Returns true when it handled the key. Enter with an empty draft is left alone:
 * it submits the form, as in any text field.
 */
export function commonKeyDown(e: React.KeyboardEvent<HTMLInputElement>, field: TagField): boolean {
  if (e.key === 'Backspace' && field.backspace()) {
    e.preventDefault();
    return true;
  }
  if (e.key === 'Enter' && field.typed !== '') {
    e.preventDefault();
    field.commitDraft();
    return true;
  }
  return false;
}

/** Keeps the input focused when a row or button is pressed, so the field does not see a blur (and keep the draft) first. */
export const keepFocus = (e: React.SyntheticEvent): void => e.preventDefault();
