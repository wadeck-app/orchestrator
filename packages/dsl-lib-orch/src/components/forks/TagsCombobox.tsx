import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { FieldWrapper } from '@wadeck-app/dsl-ui';
import { commonKeyDown, keepFocus, useTagField, type TagAutocompleteProps } from '../tag-autocomplete/tag-field.js';

/**
 * @dsl-view-candidate status: ready-to-propose
 *
 * @fork
 * @upstream FieldTagsAutocomplete
 * @lacks chips plus a fuzzy suggestion list with matched letters and usage counts, and an always-present Create row that never forces the typed text; FieldTags has no suggestions and FieldAutocomplete picks one value from a fixed list
 * @considered FieldTags, Tag, FieldText, FieldAutocomplete, FieldMultiSelect
 */

const DEFAULT_MAX_SUGGESTIONS = 8;

// @formatter:off
const TAG_INPUT_CLS  = 'min-w-[8rem] flex-1 bg-transparent py-0.5 text-sm text-content placeholder:text-muted focus:outline-none disabled:cursor-not-allowed';
const BOX_CLS        = 'mt-1 flex flex-wrap items-center gap-1.5 rounded border border-border bg-surface px-2 py-1.5 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary';
const BOX_OFF_CLS    = 'opacity-60';
const CHIP_CLS       = 'inline-flex items-center gap-1 rounded bg-muted-bg px-2 py-0.5 text-xs text-content';
const REMOVE_CLS     = 'text-muted hover:text-content disabled:cursor-not-allowed';
const ROW_CLS        = 'flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-sm text-content';
const ROW_ACTIVE_CLS = 'bg-primary/10';
const POPOVER_CLS    = 'absolute left-0 right-0 z-20 mt-1 max-h-60 overflow-auto rounded border border-border bg-surface py-1 shadow-lg';
// @formatter:on

const defaultRemoveLabel = (tag: string): string => `Remove tag ${tag}`;
const defaultCreateLabel = (text: string): string => `Create “${text}”`;
const defaultAddLabel = (text: string): string => `Add “${text}”`;

/** `text` with the matched characters in bold. */
function highlighted(text: string, matched: readonly number[]): React.ReactElement {
	const hit = new Set(matched);
	return (
		<span>
			{Array.from(text).map((ch, i) => (hit.has(i) ? <strong key={i} className="font-semibold text-primary">{ch}</strong> : <React.Fragment key={i}>{ch}</React.Fragment>))}
		</span>
	);
}

/**
 * Chips and dropdown combobox (GitHub / Linear labels): a fuzzy list with the matched letters highlighted and an
 * always-present last row that creates the typed text. Nothing is selected until the user arrows onto a row, so Enter
 * creates exactly what was typed. Leaving the whole field (focus goes outside it) keeps what was typed as a tag: a form
 * saves from the chips, so a draft left in the box would be lost silently.
 *
 * Keys: ArrowDown / ArrowUp move over the rows (the first ArrowDown opens the list), Enter or Tab takes the row moved onto,
 * Enter without one keeps the typed text, a comma commits it (pasted lists are split), Backspace in an empty input removes
 * the last chip, Escape closes an open list (and only then: a closed field lets Escape reach its dialog).
 */
export function TagsCombobox(props: TagAutocompleteProps): React.ReactElement {
	const {
		label, description, helpText, required, error, placeholder, disabled = false, countLabel,
		maxSuggestions = DEFAULT_MAX_SUGGESTIONS, removeLabel = defaultRemoveLabel, listLabel = 'Tag suggestions',
		createLabel = defaultCreateLabel, addLabel = defaultAddLabel,
	} = props;
	const field = useTagField(props);
	const [open, setOpen] = useState(false);
	// -1: no row chosen, so Enter keeps the typed text.
	const [active, setActive] = useState(-1);

	const suggestions = field.ranked.slice(0, Math.max(0, maxSuggestions));
	const hasCreate = field.typed !== '' && !field.value.includes(field.typed);
	const rowCount = suggestions.length + (hasCreate ? 1 : 0);
	const isOpen = open && !disabled && rowCount > 0;
	const createText = (field.pool.includes(field.typed) ? addLabel : createLabel)(field.typed);

	// The arrowed row stays inside the scrolled list. `scrollIntoView` is missing in some test environments.
	useEffect(() => {
		if (isOpen && active >= 0) {
			document.getElementById(field.optionId(active))?.scrollIntoView?.({ block: 'nearest' });
		}
	}, [isOpen, active, field]);

	const pickRow = (index: number): void => {
		field.pick(index < suggestions.length ? suggestions[index].tag : field.typed);
		setActive(-1);
	};

	const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			setOpen(true);
			setActive(a => Math.min(a + 1, rowCount - 1));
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
		<FieldWrapper label={label} description={description} helpText={helpText} required={required} error={error} id={field.inputId}>
			{control => (
				<div
					className="relative"
					onBlur={e => {
						if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
							field.commitDraft();
							setOpen(false);
							setActive(-1);
						}
					}}
				>
					{/* A click on the empty part of the box puts the caret in the input, like a text field. */}
					<div className={`${BOX_CLS}${disabled ? ` ${BOX_OFF_CLS}` : ''}`} onClick={() => field.inputRef.current?.focus()}>
						{field.value.map((tag, i) => (
							<span key={tag} className={CHIP_CLS} data-testid="tag-chip">
								{tag}
								{/* violations-suppress: react/no-raw-button compact chip remove button - Button component doesn't fit the chip pattern */}
								<button
									type="button"
									aria-label={removeLabel(tag)}
									className={REMOVE_CLS}
									disabled={disabled}
									onClick={e => { e.stopPropagation(); field.removeAt(i); field.inputRef.current?.focus(); }}
								>
									<X size={12} aria-hidden="true" />
								</button>
							</span>
						))}
						{/* violations-suppress: react/no-raw-input chips input with combobox ARIA and caret handling - FieldText offers none of it */}
						<input
							{...control}
							ref={field.inputRef}
							type="text"
							role="combobox"
							aria-autocomplete="list"
							aria-expanded={isOpen}
							aria-controls={isOpen ? field.listboxId : undefined}
							aria-activedescendant={isOpen && active >= 0 ? field.optionId(active) : undefined}
							autoComplete="off"
							spellCheck={false}
							disabled={disabled}
							value={field.draft}
							placeholder={field.value.length === 0 ? placeholder : undefined}
							className={TAG_INPUT_CLS}
							onChange={e => { field.changeDraft(e.target.value); setOpen(true); setActive(-1); }}
							onFocus={() => setOpen(true)}
							onKeyDown={onKeyDown}
						/>
					</div>
					{isOpen && (
						<ul id={field.listboxId} role="listbox" aria-label={listLabel} className={POPOVER_CLS}>
							{suggestions.map((s, i) => (
								<li
									key={s.tag}
									id={field.optionId(i)}
									role="option"
									aria-selected={active === i}
									className={`${ROW_CLS} ${active === i ? ROW_ACTIVE_CLS : 'hover:bg-muted-bg'}`}
									onMouseDown={keepFocus}
									onClick={() => pickRow(i)}
								>
									{highlighted(s.tag, s.matched)}
									{countLabel !== undefined && <span className="text-xs text-muted">{countLabel(field.counts[s.tag])}</span>}
								</li>
							))}
							{hasCreate && (
								<li
									id={field.optionId(suggestions.length)}
									role="option"
									aria-selected={active === suggestions.length}
									className={`${ROW_CLS} border-t border-border ${active === suggestions.length ? ROW_ACTIVE_CLS : 'hover:bg-muted-bg'}`}
									onMouseDown={keepFocus}
									onClick={() => pickRow(suggestions.length)}
								>
									<span>{createText}</span>
								</li>
							)}
						</ul>
					)}
				</div>
			)}
		</FieldWrapper>
	);
}
