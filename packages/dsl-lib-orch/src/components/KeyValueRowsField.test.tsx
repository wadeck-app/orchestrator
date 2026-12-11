import React, { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeyValueRowsField, type KeyValueRow, type KeyValueRowsFieldProps } from './KeyValueRowsField.js';
import { resetAuthoringMistakes } from './forks/reportAuthoringMistake.js';

beforeEach(() => resetAuthoringMistakes());
afterEach(() => vi.restoreAllMocks());

const BASE: KeyValueRowsFieldProps = {
	label: 'Headers',
	rows: [],
	onChange: () => {},
	keyLabel: 'Header name',
	valueLabel: 'Header value',
	keyPlaceholder: 'name',
	valuePlaceholder: 'value',
	removeLabel: n => `Remove header ${n}`,
	addLabel: 'Add header',
};

// Controlled by a real state, with the current rows readable.
function Harness({ initial, ...rest }: { initial: KeyValueRow[] } & Partial<KeyValueRowsFieldProps>): React.ReactElement {
	const [rows, setRows] = useState(initial);
	return (
		<>
			<KeyValueRowsField {...BASE} {...rest} rows={rows} onChange={setRows} />
			<output data-testid="rows">{JSON.stringify(rows)}</output>
		</>
	);
}
const stored = (): KeyValueRow[] => JSON.parse(screen.getByTestId('rows').textContent ?? '[]') as KeyValueRow[];

describe('KeyValueRowsField', () => {
	it('is a named group holding the label, the description and one add button when there is no row', () => {
		render(<KeyValueRowsField {...BASE} description="Sent with every request." />);
		const group = screen.getByRole('group', { name: 'Headers' });
		expect(within(group).getByText('Sent with every request.')).toBeInTheDocument();
		expect(within(group).getByRole('button', { name: 'Add header' })).toBeInTheDocument();
		expect(screen.queryAllByRole('textbox')).toHaveLength(0);
		expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
	});

	it('names the two boxes and the remove button of each row, with a 1-based position', () => {
		render(<KeyValueRowsField {...BASE} rows={[{ key: 'a', value: '1' }, { key: 'b', value: '2' }]} />);
		expect(screen.getAllByRole('textbox', { name: 'Header name' }).map(i => (i as HTMLInputElement).value)).toEqual(['a', 'b']);
		expect(screen.getAllByRole('textbox', { name: 'Header value' }).map(i => (i as HTMLInputElement).value)).toEqual(['1', '2']);
		expect(screen.getByRole('button', { name: 'Remove header 1' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Remove header 2' })).toBeInTheDocument();
	});

	it('shows the placeholders of both boxes', () => {
		render(<KeyValueRowsField {...BASE} rows={[{ key: '', value: '' }]} />);
		expect(screen.getByPlaceholderText('name')).toBeInTheDocument();
		expect(screen.getByPlaceholderText('value')).toBeInTheDocument();
	});

	it('adds an empty row at the end', async () => {
		const user = userEvent.setup();
		render(<Harness initial={[{ key: 'a', value: '1' }]} />);
		await user.click(screen.getByRole('button', { name: 'Add header' }));
		expect(stored()).toStrictEqual([{ key: 'a', value: '1' }, { key: '', value: '' }]);
		expect(screen.getByRole('button', { name: 'Remove header 2' })).toBeInTheDocument();
	});

	it('edits the key of one row and leaves its value and the other rows alone', async () => {
		const user = userEvent.setup();
		render(<Harness initial={[{ key: 'a', value: '1' }, { key: 'b', value: '2' }]} />);
		await user.type(screen.getAllByRole('textbox', { name: 'Header name' })[1], 'x');
		expect(stored()).toStrictEqual([{ key: 'a', value: '1' }, { key: 'bx', value: '2' }]);
	});

	it('edits the value of one row and leaves its key alone', async () => {
		const user = userEvent.setup();
		render(<Harness initial={[{ key: 'a', value: '1' }, { key: 'b', value: '2' }]} />);
		await user.type(screen.getAllByRole('textbox', { name: 'Header value' })[0], '9');
		expect(stored()).toStrictEqual([{ key: 'a', value: '19' }, { key: 'b', value: '2' }]);
	});

	it('removes exactly the row whose button was pressed, middle included', async () => {
		const user = userEvent.setup();
		render(<Harness initial={[{ key: 'a', value: '1' }, { key: 'b', value: '2' }, { key: 'c', value: '3' }]} />);
		await user.click(screen.getByRole('button', { name: 'Remove header 2' }));
		expect(stored()).toStrictEqual([{ key: 'a', value: '1' }, { key: 'c', value: '3' }]);
		expect(screen.getAllByRole('textbox', { name: 'Header name' })).toHaveLength(2);
	});

	it('removing the last row leaves the add button, and a row can be added again', async () => {
		const user = userEvent.setup();
		render(<Harness initial={[{ key: 'a', value: '1' }]} />);
		await user.click(screen.getByRole('button', { name: 'Remove header 1' }));
		expect(stored()).toStrictEqual([]);
		await user.click(screen.getByRole('button', { name: 'Add header' }));
		expect(stored()).toStrictEqual([{ key: '', value: '' }]);
	});

	it('is reachable and operable with the keyboard only', async () => {
		const user = userEvent.setup();
		render(<Harness initial={[{ key: 'a', value: '1' }]} />);
		await user.tab();
		expect(screen.getByRole('textbox', { name: 'Header name' })).toHaveFocus();
		await user.tab();
		expect(screen.getByRole('textbox', { name: 'Header value' })).toHaveFocus();
		await user.tab();
		expect(screen.getByRole('button', { name: 'Remove header 1' })).toHaveFocus();
		await user.tab();
		expect(screen.getByRole('button', { name: 'Add header' })).toHaveFocus();
		await user.keyboard('{Enter}');
		expect(stored()).toHaveLength(2);
	});

	it('gives the key box the number type when asked, and the value box never', () => {
		render(<KeyValueRowsField {...BASE} keyType="number" rows={[{ key: '2', value: 'x' }]} />);
		expect(screen.getByRole('spinbutton', { name: 'Header name' })).toBeInTheDocument();
		expect(screen.getByRole('textbox', { name: 'Header value' })).toBeInTheDocument();
	});

	it('locks every box and button when locked, and emits nothing', async () => {
		const onChange = vi.fn();
		const user = userEvent.setup();
		render(<KeyValueRowsField {...BASE} rows={[{ key: 'a', value: '1' }]} onChange={onChange} disabled />);
		expect(screen.getByRole('textbox', { name: 'Header name' })).toBeDisabled();
		expect(screen.getByRole('textbox', { name: 'Header value' })).toBeDisabled();
		expect(screen.getByRole('button', { name: 'Remove header 1' })).toBeDisabled();
		expect(screen.getByRole('button', { name: 'Add header' })).toBeDisabled();
		await user.click(screen.getByRole('button', { name: 'Add header' }));
		expect(onChange).not.toHaveBeenCalled();
	});

	it('keeps empty and duplicate keys as typed', async () => {
		const user = userEvent.setup();
		render(<Harness initial={[{ key: 'a', value: '1' }, { key: '', value: '' }]} />);
		await user.type(screen.getAllByRole('textbox', { name: 'Header name' })[1], 'a');
		expect(stored()).toStrictEqual([{ key: 'a', value: '1' }, { key: 'a', value: '' }]);
	});

	describe('odd input degrades with one warning', () => {
		it('shows no row, and warns, when rows is not an array', () => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			render(<KeyValueRowsField {...BASE} rows={'oops' as never} />);
			expect(screen.queryAllByRole('textbox')).toHaveLength(0);
			expect(screen.getByRole('button', { name: 'Add header' })).toBeInTheDocument();
			expect(warn).toHaveBeenCalledTimes(1);
			expect(warn.mock.calls[0][0]).toContain('`rows` must be an array');
		});

		it('adding while rows is not an array starts a fresh list', async () => {
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			const onChange = vi.fn();
			const user = userEvent.setup();
			render(<KeyValueRowsField {...BASE} rows={null as never} onChange={onChange} />);
			await user.click(screen.getByRole('button', { name: 'Add header' }));
			expect(onChange).toHaveBeenCalledWith([{ key: '', value: '' }]);
		});

		it('draws a row that is null or lacks its text as an empty row', () => {
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			render(<KeyValueRowsField {...BASE} rows={[null, { key: 3, value: undefined }] as never} />);
			const keys = screen.getAllByRole('textbox', { name: 'Header name' }) as HTMLInputElement[];
			expect(keys.map(k => k.value)).toEqual(['', '']);
		});

		it('names the remove buttons "Remove row N" and warns when removeLabel is not a function', () => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			render(<KeyValueRowsField {...BASE} rows={[{ key: 'a', value: '1' }]} removeLabel={undefined as never} />);
			expect(screen.getByRole('button', { name: 'Remove row 1' })).toBeInTheDocument();
			expect(warn).toHaveBeenCalledWith(expect.stringContaining('`removeLabel` must be a function'));
		});

		it('does not throw when onChange is missing, and warns', async () => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			const user = userEvent.setup();
			render(<KeyValueRowsField {...BASE} onChange={undefined as never} />);
			await user.click(screen.getByRole('button', { name: 'Add header' }));
			expect(warn).toHaveBeenCalledWith(expect.stringContaining('`onChange` is not a function'));
		});

		it.each([
			['keyLabel', { keyLabel: '' }, 'keyLabel'],
			['valueLabel', { valueLabel: '' }, 'valueLabel'],
			['addLabel', { addLabel: '' }, 'addLabel'],
			['label', { label: '' }, '`label` is empty'],
		] as const)('warns when %s is empty', (_name, patchProps, text) => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			render(<KeyValueRowsField {...BASE} {...patchProps} />);
			expect(warn).toHaveBeenCalledWith(expect.stringContaining(text));
		});

		it('writes nothing for a well-formed call', () => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			render(<KeyValueRowsField {...BASE} rows={[{ key: 'a', value: '1' }]} />);
			expect(warn).not.toHaveBeenCalled();
		});
	});
});
