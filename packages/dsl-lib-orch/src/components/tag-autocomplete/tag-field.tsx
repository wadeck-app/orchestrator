import React, { useCallback, useId, useMemo, useRef, useState } from 'react';
import { reportAuthoringMistake } from '../forks/reportAuthoringMistake.js';
import { rankTags, tagCounts, uniqueTags, type RankedTag } from './rank-tags.js';

/**
 * @dsl-view-candidate status: incubating
 *
 * The props of the tags autocomplete (forks/TagsCombobox.tsx) and the state behind it. The field is controlled: the chips are
 * `value`, and every change goes through `onChange`.
 */
export interface TagAutocompleteProps {
	/**
	 * What to suggest: one entry per use of a tag, so a tag used three times appears three times (the repeats are the usage
	 * counts, which order otherwise equal matches and feed `countLabel`). Only the distinct tags are listed.
	 */
	suggestions: string[];
	/** The chosen tags, shown as chips. */
	value: string[];
	onChange: (next: string[]) => void;
	/** The id of the input (the label points at it). Default: generated. */
	id?: string;
	label: string;
	description?: string;
	/** Small muted text under the field (a format, a hint); it describes the input (aria-describedby). */
	helpText?: string;
	required?: boolean;
	/** Validation message shown under the field; it also marks the input invalid. */
	error?: string;
	placeholder?: string;
	/** Locks the input and the chips. @default false */
	disabled?: boolean;
	/** At most this many suggestion rows (the Create row comes on top of them). @default 8 */
	maxSuggestions?: number;
	/** The usage count of a suggestion as text, such as `n => \`${n} uses\``. Without it no count is shown. */
	countLabel?: (count: number) => string;
	/** The name of the remove button of a chip. @default tag => `Remove tag ${tag}` */
	removeLabel?: (tag: string) => string;
	/** The name of the suggestion list. @default 'Tag suggestions' */
	listLabel?: string;
	/** The text of the last row when the typed text is not a known tag. @default text => `Create “${text}”` */
	createLabel?: (text: string) => string;
	/** The text of the last row when the typed text is a known tag. @default text => `Add “${text}”` */
	addLabel?: (text: string) => string;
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
	/** Every distinct suggested tag. */
	pool: string[];
	counts: Record<string, number>;
	/** Suggested tags matching the draft, best first, without the tags already chosen. */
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

const NO_TAGS: string[] = [];

// The strings of a list that should hold only strings; anything else is said once and left out, so one odd entry does not take
// the field down.
function onlyStrings(list: unknown, prop: string, label: string): string[] {
	if (list === undefined) {
		return NO_TAGS;
	}
	if (!Array.isArray(list)) {
		reportAuthoringMistake(`TagsCombobox "${label}": \`${prop}\` must be an array of strings, got ${list === null ? 'null' : typeof list}. Using an empty list.`);
		return NO_TAGS;
	}
	const kept = list.filter((item): item is string => typeof item === 'string');
	if (kept.length !== list.length) {
		reportAuthoringMistake(`TagsCombobox "${label}": \`${prop}\` holds ${list.length - kept.length} entries that are not strings; they are ignored.`);
	}
	return kept.length === list.length ? list : kept;
}

export function useTagField({ suggestions, value: rawValue, onChange: rawOnChange, id, label }: TagAutocompleteProps): TagField {
	const uid = useId();
	const inputId = id ?? `${uid}-tags`;
	const listboxId = `${inputId}-listbox`;
	const inputRef = useRef<HTMLInputElement | null>(null);
	const [draft, setDraft] = useState('');
	const value = useMemo(() => onlyStrings(rawValue, 'value', label), [rawValue, label]);
	const existing = useMemo(() => onlyStrings(suggestions, 'suggestions', label), [suggestions, label]);
	if (typeof rawOnChange !== 'function') {
		reportAuthoringMistake(`TagsCombobox "${label}": \`onChange\` is not a function, so no change can be kept.`);
	}
	const onChange = useCallback((next: string[]): void => {
		if (typeof rawOnChange === 'function') {
			rawOnChange(next);
		}
	}, [rawOnChange]);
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

/**
 * Keys of the tag input. Backspace in an empty draft removes the last chip; Enter with a draft keeps exactly what was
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
