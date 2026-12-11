import React, { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TagAutocompleteProps } from '../tag-autocomplete/tag-field.js';
import { TagsCombobox } from './TagsCombobox.js';
import { resetAuthoringMistakes } from './reportAuthoringMistake.js';

beforeEach(() => resetAuthoringMistakes());
afterEach(() => vi.restoreAllMocks());

// permanent is used twice, so it carries a count of 2.
const SUGGESTIONS = ['permanent', 'permanent', 'temp', 'daily-retry'];

type Extra = Partial<TagAutocompleteProps>;

function Harness({ initial = [], onSubmit, ...extra }: { initial?: string[]; onSubmit?: () => void } & Extra): React.ReactElement {
	const [value, setValue] = useState<string[]>(initial);
	return (
		<form onSubmit={e => { e.preventDefault(); onSubmit?.(); }}>
			<TagsCombobox suggestions={SUGGESTIONS} label="Tags" placeholder="one, two" {...extra} value={value} onChange={setValue} />
			<output data-testid="value">{JSON.stringify(value)}</output>
			{/* violations-suppress: react/no-raw-button test focus target */}
			<button type="button">elsewhere</button>
		</form>
	);
}

const stored = (): string[] => JSON.parse(screen.getByTestId('value').textContent ?? '[]') as string[];
const input = (): HTMLInputElement => screen.getByRole('combobox', { name: 'Tags' }) as HTMLInputElement;
const quiet = (): ReturnType<typeof vi.spyOn> => vi.spyOn(console, 'warn').mockImplementation(() => {});

describe('TagsCombobox: chips and typing', () => {
	it('renders a labelled combobox and the committed tags as chips', () => {
		render(<Harness initial={['alpha']} />);
		expect(input()).toBeInTheDocument();
		expect(screen.getByText('alpha')).toBeInTheDocument();
	});

	it('shows the placeholder only while there is no chip', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		expect(input()).toHaveAttribute('placeholder', 'one, two');
		await user.type(input(), 'a{Enter}');
		expect(input()).not.toHaveAttribute('placeholder');
	});

	it('never forces a suggestion: Enter keeps exactly what was typed', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'perm{Enter}');
		expect(stored()).toEqual(['perm']);
		expect(input().value).toBe('');
	});

	it('keeps a typo as typed on Enter instead of correcting it', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'prem{Enter}');
		expect(stored()).toEqual(['prem']);
	});

	it('commits the typed text on a comma', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'perm,');
		expect(stored()).toEqual(['perm']);
		expect(input().value).toBe('');
		await user.type(input(), 'a, b,');
		expect(stored()).toEqual(['perm', 'a', 'b']);
	});

	it('splits a pasted list on commas', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.click(input());
		await user.paste('one, two,three');
		expect(stored()).toEqual(['one', 'two']);
		expect(input().value).toBe('three');
	});

	it('Backspace in an empty input removes the last chip, and only then', async () => {
		const user = userEvent.setup();
		render(<Harness initial={['a', 'b']} />);
		await user.type(input(), 'x{Backspace}');
		expect(stored()).toEqual(['a', 'b']);
		await user.keyboard('{Backspace}');
		expect(stored()).toEqual(['a']);
	});

	it('Backspace in an empty input with no chip does nothing', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.click(input());
		await user.keyboard('{Backspace}');
		expect(stored()).toEqual([]);
	});

	it('removes a chip with its button, and puts the caret back in the input', async () => {
		const user = userEvent.setup();
		render(<Harness initial={['a', 'b']} />);
		await user.click(screen.getByRole('button', { name: 'Remove tag a' }));
		expect(stored()).toEqual(['b']);
		expect(input()).toHaveFocus();
	});

	it('does not add a tag twice, nor an empty one', async () => {
		const user = userEvent.setup();
		render(<Harness initial={['a']} />);
		await user.type(input(), 'a{Enter}');
		await user.type(input(), '   {Enter}');
		expect(stored()).toEqual(['a']);
	});

	it('keeps what was typed when focus leaves the field, so a save does not lose it', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'pending');
		await user.click(screen.getByRole('button', { name: 'elsewhere' }));
		expect(stored()).toEqual(['pending']);
	});

	it('keeps the draft while focus moves inside the field (back to a chip button)', async () => {
		const user = userEvent.setup();
		render(<Harness initial={['a']} />);
		await user.type(input(), 'pending');
		await user.tab({ shift: true });
		expect(screen.getByRole('button', { name: 'Remove tag a' })).toHaveFocus();
		expect(stored()).toEqual(['a']);
		expect(input().value).toBe('pending');
	});

	it('does not submit the surrounding form on Enter while typing, and does on Enter with nothing typed', async () => {
		const submit = vi.fn();
		const user = userEvent.setup();
		render(<Harness onSubmit={submit} />);
		await user.type(input(), 'perm{Enter}');
		expect(submit).not.toHaveBeenCalled();
		await user.keyboard('{Enter}');
		expect(submit).toHaveBeenCalledTimes(1);
	});

	it('treats tags as case-sensitive when adding (the list hides case variants, the field does not merge them)', async () => {
		const user = userEvent.setup();
		render(<Harness initial={['perm']} />);
		await user.type(input(), 'Perm{Enter}');
		expect(stored()).toEqual(['perm', 'Perm']);
	});
});

describe('TagsCombobox: the suggestion list', () => {
	it('lists fuzzy matches with the matched letters highlighted and a last Create row', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'ret');
		const options = screen.getAllByRole('option');
		expect(options[0]).toHaveTextContent('daily-retry');
		expect(options[0].querySelectorAll('strong')).toHaveLength(3);
		expect(options[options.length - 1]).toHaveTextContent('Create “ret”');
	});

	it('is a named listbox that the input controls, and the input reports it open', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		expect(input()).toHaveAttribute('aria-expanded', 'false');
		await user.type(input(), 'perm');
		const list = screen.getByRole('listbox', { name: 'Tag suggestions' });
		expect(input()).toHaveAttribute('aria-expanded', 'true');
		expect(input()).toHaveAttribute('aria-controls', list.id);
		expect(input()).toHaveAttribute('aria-autocomplete', 'list');
	});

	it('opens on focus with every suggestion (alphabetical) when nothing is typed, and no Create row', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.click(input());
		const options = screen.getAllByRole('option');
		expect(options.map(o => o.textContent)).toEqual(['daily-retry', 'permanent', 'temp']);
	});

	it('chooses nothing until an arrow key is used, then Enter takes the row', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'perm');
		expect(input()).not.toHaveAttribute('aria-activedescendant');
		expect(screen.getAllByRole('option').every(o => o.getAttribute('aria-selected') === 'false')).toBe(true);
		await user.keyboard('{ArrowDown}');
		expect(input()).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[0].id);
		expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
		await user.keyboard('{Enter}');
		expect(stored()).toEqual(['permanent']);
	});

	it('ArrowUp goes back up and past the first row to no row, so Enter keeps the typed text again', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'perm{ArrowDown}{ArrowDown}{ArrowUp}');
		expect(input()).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[0].id);
		await user.keyboard('{ArrowUp}');
		expect(input()).not.toHaveAttribute('aria-activedescendant');
		await user.keyboard('{Enter}');
		expect(stored()).toEqual(['perm']);
	});

	it('ArrowDown stops on the last row (the Create row) instead of wrapping', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'perm{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
		const options = screen.getAllByRole('option');
		expect(input()).toHaveAttribute('aria-activedescendant', options[options.length - 1].id);
	});

	it('ArrowDown reopens a list that Escape closed', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'perm{Escape}');
		expect(screen.queryByRole('listbox')).toBeNull();
		await user.keyboard('{ArrowDown}');
		expect(screen.getByRole('listbox')).toBeInTheDocument();
	});

	it('Tab takes the arrowed row; without an arrowed row it leaves the field and keeps the typed text', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'perm{ArrowDown}{Tab}');
		expect(stored()).toEqual(['permanent']);
		await user.type(input(), 'ne{Tab}');
		expect(stored()).toEqual(['permanent', 'ne']);
	});

	it('arrowing to the Create row creates the typed text', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'perm{ArrowDown}{ArrowDown}{Enter}');
		expect(stored()).toEqual(['perm']);
	});

	it('picks a row with the mouse and closes on Escape', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'te');
		await user.click(screen.getByRole('option', { name: /temp/ }));
		expect(stored()).toEqual(['temp']);
		await user.type(input(), 'perm{Escape}');
		expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
		expect(input().value).toBe('perm');
	});

	it('picks the Create row with the mouse', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'zzzz');
		await user.click(screen.getByRole('option', { name: 'Create “zzzz”' }));
		expect(stored()).toEqual(['zzzz']);
	});

	it('keeps the caret in the input while a row is pressed', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'te');
		await user.click(screen.getByRole('option', { name: /temp/ }));
		expect(input()).toHaveFocus();
	});

	it('Escape on a closed list is left to the page (a dialog can close), on an open one it is kept', async () => {
		const pageEscape = vi.fn();
		const user = userEvent.setup();
		render(<div onKeyDown={e => e.key === 'Escape' && pageEscape()}><Harness /></div>);
		await user.type(input(), 'perm{Escape}');
		expect(pageEscape).not.toHaveBeenCalled();
		await user.keyboard('{Escape}');
		expect(pageEscape).toHaveBeenCalledTimes(1);
	});

	it('shows no suggestion row for text that matches nothing, only Create', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'zzzz');
		const options = screen.getAllByRole('option');
		expect(options).toHaveLength(1);
		expect(options[0]).toHaveTextContent('Create “zzzz”');
	});

	it('says Add, not Create, for a typed text that is a known tag', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'temp');
		const options = screen.getAllByRole('option');
		expect(options[options.length - 1]).toHaveTextContent('Add “temp”');
	});

	it('offers no Create row for a tag that is already a chip, and no suggestion for chosen tags', async () => {
		const user = userEvent.setup();
		render(<Harness initial={['temp']} />);
		await user.type(input(), 'temp');
		expect(screen.queryByRole('listbox')).toBeNull();
		expect(input()).toHaveAttribute('aria-expanded', 'false');
	});

	it('limits the suggestion rows to maxSuggestions and keeps the Create row on top of them', async () => {
		const user = userEvent.setup();
		render(<Harness suggestions={['t1', 't2', 't3', 't4', 't5']} maxSuggestions={2} />);
		await user.type(input(), 't');
		const options = screen.getAllByRole('option');
		expect(options.map(o => o.textContent)).toEqual(['t1', 't2', 'Create “t”']);
	});

	it('shows the Create row alone when there is nothing to suggest', async () => {
		const user = userEvent.setup();
		render(<Harness suggestions={[]} />);
		await user.click(input());
		expect(screen.queryByRole('listbox')).toBeNull();
		await user.type(input(), 'solo');
		expect(screen.getAllByRole('option')).toHaveLength(1);
		await user.keyboard('{Enter}');
		expect(stored()).toEqual(['solo']);
	});

	it('scrolls the arrowed row into view', async () => {
		const scrollIntoView = vi.fn();
		// jsdom has no scrollIntoView: the stub is removed again with the element prototype's own property.
		Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scrollIntoView });
		try {
			const user = userEvent.setup();
			render(<Harness />);
			await user.type(input(), 'perm{ArrowDown}');
			expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
		} finally {
			delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
		}
	});
});

describe('TagsCombobox: counts and wording', () => {
	it('shows no usage count unless countLabel is given', async () => {
		const user = userEvent.setup();
		render(<Harness />);
		await user.type(input(), 'perm');
		expect(screen.getByRole('option', { name: /permanent/ })).toHaveTextContent(/^permanent$/);
	});

	it('shows the usage count of each suggestion through countLabel', async () => {
		const user = userEvent.setup();
		render(<Harness countLabel={n => `${n} uses`} />);
		await user.click(input());
		expect(screen.getByRole('option', { name: /permanent/ })).toHaveTextContent('permanent2 uses');
		expect(screen.getByRole('option', { name: /temp/ })).toHaveTextContent('temp1 uses');
	});

	it('orders equally good matches by usage', async () => {
		const user = userEvent.setup();
		render(<Harness suggestions={['aa', 'ab', 'ab']} />);
		await user.type(input(), 'a');
		expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['ab', 'aa', 'Create “a”']);
	});

	it('takes every wording from the props', async () => {
		const user = userEvent.setup();
		render(
			<Harness
				initial={['x']}
				removeLabel={t => `Drop ${t}`}
				listLabel="Matching topics"
				createLabel={t => `New topic ${t}`}
				addLabel={t => `Use topic ${t}`}
			/>
		);
		expect(screen.getByRole('button', { name: 'Drop x' })).toBeInTheDocument();
		await user.type(input(), 'zz');
		expect(screen.getByRole('listbox', { name: 'Matching topics' })).toBeInTheDocument();
		expect(screen.getByRole('option', { name: 'New topic zz' })).toBeInTheDocument();
		await user.clear(input());
		await user.type(input(), 'temp');
		expect(screen.getByRole('option', { name: 'Use topic temp' })).toBeInTheDocument();
	});
});

describe('TagsCombobox: field chrome and disabled', () => {
	it('uses the given id for the input, and the label points at it', () => {
		render(<Harness id="my-tags" />);
		expect(input()).toHaveAttribute('id', 'my-tags');
	});

	it('shows the description and the error, marks the input invalid and described by them', () => {
		render(<Harness description="Used to group runs." helpText="Comma separated." error="Too many tags." required />);
		expect(screen.getByText('Used to group runs.')).toBeInTheDocument();
		expect(screen.getByText('Too many tags.')).toBeInTheDocument();
		expect(input()).toHaveAttribute('aria-invalid', 'true');
		expect(input()).toHaveAttribute('aria-required', 'true');
		const described = (input().getAttribute('aria-describedby') ?? '').split(' ').map(id => document.getElementById(id)?.textContent);
		expect(described).toEqual(expect.arrayContaining(['Too many tags.', 'Comma separated.']));
	});

	it('is not marked invalid without an error', () => {
		render(<Harness />);
		expect(input()).not.toHaveAttribute('aria-invalid');
	});

	it('locks the input and the chips when disabled, and opens no list', async () => {
		const onChange = vi.fn();
		const user = userEvent.setup();
		render(<TagsCombobox suggestions={SUGGESTIONS} value={['a']} onChange={onChange} label="Tags" disabled />);
		expect(input()).toBeDisabled();
		expect(screen.getByRole('button', { name: 'Remove tag a' })).toBeDisabled();
		await user.click(input());
		await user.click(screen.getByRole('button', { name: 'Remove tag a' }));
		expect(screen.queryByRole('listbox')).toBeNull();
		expect(onChange).not.toHaveBeenCalled();
	});
});

describe('TagsCombobox: odd input degrades with one warning', () => {
	it('lists nothing, and warns, when suggestions is not an array; typing still works', async () => {
		const warn = quiet();
		const user = userEvent.setup();
		render(<Harness suggestions={'oops' as never} />);
		await user.type(input(), 'solo{Enter}');
		expect(stored()).toEqual(['solo']);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn.mock.calls[0][0]).toContain('`suggestions` must be an array of strings');
	});

	it('ignores the entries of suggestions that are not strings, and says how many', async () => {
		const warn = quiet();
		const user = userEvent.setup();
		render(<Harness suggestions={['temp', 3, null, { a: 1 }] as never} />);
		await user.click(input());
		expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['temp']);
		expect(warn).toHaveBeenCalledWith(expect.stringContaining('3 entries that are not strings'));
	});

	it('shows no chip, and warns, when value is not an array', () => {
		const warn = quiet();
		render(<TagsCombobox suggestions={SUGGESTIONS} value={'a, b' as never} onChange={() => {}} label="Tags" />);
		expect(screen.queryAllByTestId('tag-chip')).toHaveLength(0);
		expect(warn).toHaveBeenCalledWith(expect.stringContaining('`value` must be an array of strings, got string'));
	});

	it('does not throw when onChange is missing, and warns', async () => {
		const warn = quiet();
		const user = userEvent.setup();
		render(<TagsCombobox suggestions={SUGGESTIONS} value={[]} onChange={undefined as never} label="Tags" />);
		await user.type(input(), 'a{Enter}');
		expect(warn).toHaveBeenCalledWith(expect.stringContaining('`onChange` is not a function'));
	});

	it('writes nothing for a well-formed call', async () => {
		const warn = quiet();
		const user = userEvent.setup();
		render(<Harness initial={['a']} />);
		await user.type(input(), 'perm{Enter}');
		expect(warn).not.toHaveBeenCalled();
	});
});
