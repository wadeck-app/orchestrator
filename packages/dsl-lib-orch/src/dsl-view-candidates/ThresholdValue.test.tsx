import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDevWarnings } from './devWarn.js';
import { ThresholdValue } from './ThresholdValue.js';

beforeEach(() => {
	resetDevWarnings();
});

// Restores its spies itself, so it does not depend on the runner config: a console spy would otherwise keep counting in the next test.
afterEach(() => {
	vi.restoreAllMocks();
});

function spyWarn() {
	return vi.spyOn(console, 'warn').mockImplementation(() => {});
}

describe('ThresholdValue', () => {
	it('shows the text as given, with no marker when nothing is exceeded', () => {
		const { container } = render(<ThresholdValue value="12.5%" exceeded={false} />);
		expect(container).toHaveTextContent('12.5%');
		expect(screen.queryByText(/over limit/)).toBeNull();
		expect(container.querySelector('svg')).toBeNull();
	});

	it('marks an exceeded value with an icon hidden from assistive tech and a text that is read', () => {
		const { container } = render(<ThresholdValue value="97%" exceeded />);
		const icon = container.querySelector('svg');
		expect(icon).not.toBeNull();
		expect(icon).toHaveAttribute('aria-hidden', 'true');
		// Not colour alone: the words are in the content, so the text a screen reader gets is "over limit: 97%".
		expect(container).toHaveTextContent('over limit: 97%');
	});

	it('adds nothing to read around a value that is within the limit', () => {
		const { container } = render(<ThresholdValue value="3%" />);
		expect(container).toHaveTextContent(/^3%$/);
	});

	it('uses the caller\'s marker words', () => {
		const { container } = render(<ThresholdValue value="97%" exceeded label="above the ceiling" />);
		expect(container).toHaveTextContent('above the ceiling: 97%');
		expect(screen.queryByText(/over limit/)).toBeNull();
	});

	it('reads the limit out after an exceeded number, so no tooltip is needed to understand it', () => {
		const { container } = render(<ThresholdValue value={97} limit={50} format={n => `${n}%`} />);
		expect(container).toHaveTextContent('over limit: 97% (limit 50%)');
		expect(container.firstElementChild).not.toHaveAttribute('title');
	});

	it('does not read a limit out when the value is within it', () => {
		const { container } = render(<ThresholdValue value={3} limit={50} />);
		expect(container).toHaveTextContent(/^3$/);
	});

	it('puts the explanation in the title', () => {
		render(<ThresholdValue value="97%" exceeded title="Limit is 50%" />);
		expect(screen.getByTitle('Limit is 50%')).toHaveTextContent('97%');
	});

	describe('number and limit', () => {
		it.each([
			[5, 5, false],
			[5.0001, 5, true],
			[4.9999, 5, false],
			[0, 0, false],
			[1, 0, true],
			[-1, 0, false],
			[-1, -2, true],
		])('value %s against limit %s: exceeded is %s', (value, limit, exceeded) => {
			const { container } = render(<ThresholdValue value={value} limit={limit} />);
			expect(container.querySelector('svg') !== null).toBe(exceeded);
			if (exceeded) {
				expect(container).toHaveTextContent(`over limit: ${value}`);
			}
		});

		it('formats a number, and compares the number rather than the text', () => {
			const { container } = render(<ThresholdValue value={1234.5} limit={1000} format={n => `${n.toFixed(0)} MB`} />);
			expect(container).toHaveTextContent('over limit: 1235 MB');
		});

		it('shows a number with no format as it is', () => {
			const { container } = render(<ThresholdValue value={42} />);
			expect(container).toHaveTextContent(/^42$/);
		});

		it('lets an explicit exceeded override the comparison, both ways', () => {
			const over = render(<ThresholdValue value={1} limit={5} exceeded />);
			expect(over.container.querySelector('svg')).not.toBeNull();
			over.unmount();
			const under = render(<ThresholdValue value={9} limit={5} exceeded={false} />);
			expect(under.container.querySelector('svg')).toBeNull();
		});
	});

	describe('odd input degrades with one warning and never throws', () => {
		it.each([null, undefined, ''])('has no value (%j): a hyphen, and nothing to warn about', value => {
			const warn = spyWarn();
			const { container } = render(<ThresholdValue value={value as undefined} limit={5} exceeded />);
			expect(container).toHaveTextContent(/^-$/);
			expect(container.querySelector('svg')).toBeNull();
			expect(warn).not.toHaveBeenCalled();
		});

		it.each([[{}], [[1, 2]], [true], [NaN], [Infinity]])('cannot show the value %j: a hyphen and one warning', value => {
			const warn = spyWarn();
			const { container, rerender } = render(<ThresholdValue value={value as unknown as number} />);
			rerender(<ThresholdValue value={value as unknown as number} />);
			expect(container).toHaveTextContent(/^-$/);
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]![0])).toContain('ThresholdValue');
			expect(String(warn.mock.calls[0]![0])).toContain('value');
		});

		it('ignores a limit that is not a number, with one warning, and still shows the value', () => {
			const warn = spyWarn();
			const { container } = render(<ThresholdValue value={9} limit={'5' as unknown as number} />);
			expect(container).toHaveTextContent(/^9$/);
			expect(container.querySelector('svg')).toBeNull();
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]![0])).toContain('limit');
		});

		it('ignores a limit it cannot compare with a text value, and says so', () => {
			const warn = spyWarn();
			const { container } = render(<ThresholdValue value="9 MB" limit={5} />);
			expect(container).toHaveTextContent(/^9 MB$/);
			expect(container.querySelector('svg')).toBeNull();
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]![0])).toContain('exceeded');
		});

		it('does not complain about a null limit: it means there is none', () => {
			const warn = spyWarn();
			render(<ThresholdValue value={9} limit={null} />);
			expect(warn).not.toHaveBeenCalled();
		});

		it('falls back to the plain number when the format throws, with one warning', () => {
			const warn = spyWarn();
			const { container } = render(<ThresholdValue value={9} format={() => { throw new Error('boom'); }} />);
			expect(container).toHaveTextContent(/^9$/);
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]![0])).toContain('format');
		});

		it.each(['', '   '])('falls back to the plain number when the format returns %j, with one warning', blank => {
			const warn = spyWarn();
			const { container } = render(<ThresholdValue value={9} format={() => blank} />);
			expect(container).toHaveTextContent(/^9$/);
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]![0])).toContain('format');
		});

		it('falls back to the plain number when the format returns something that is not text', () => {
			const warn = spyWarn();
			const { container } = render(<ThresholdValue value={9} format={(() => ({})) as unknown as (n: number) => string} />);
			expect(container).toHaveTextContent(/^9$/);
			expect(warn).toHaveBeenCalledTimes(1);
		});

		it('ignores an exceeded that is not a boolean, with one warning', () => {
			const warn = spyWarn();
			const { container } = render(<ThresholdValue value={9} limit={5} exceeded={'yes' as unknown as boolean} />);
			// The comparison still applies: 9 > 5.
			expect(container).toHaveTextContent('over limit: 9');
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]![0])).toContain('exceeded');
		});

		it.each(['', 7, {}])('uses the default marker words when the label is %j, with one warning', label => {
			const warn = spyWarn();
			const { container } = render(<ThresholdValue value="97%" exceeded label={label as string} />);
			expect(container).toHaveTextContent('over limit: 97%');
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]![0])).toContain('label');
		});

		it('ignores a title that is not text, with one warning', () => {
			const warn = spyWarn();
			const { container } = render(<ThresholdValue value="3%" title={{} as unknown as string} />);
			expect(container.firstElementChild).not.toHaveAttribute('title');
			expect(warn).toHaveBeenCalledTimes(1);
		});
	});

	it('does not warn on valid input', () => {
		const warn = spyWarn();
		render(<ThresholdValue value={9} limit={5} format={n => `${n} u`} label="too high" title="why" />);
		render(<ThresholdValue value="text" exceeded={false} />);
		expect(warn).not.toHaveBeenCalled();
	});
});
