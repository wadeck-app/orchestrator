import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDurationText, formatOverrunText, formatRemainingText } from './etaText.js';
import { resetDevWarnings } from './devWarn.js';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;

beforeEach(() => {
	resetDevWarnings();
});

// Restores its spies itself, so it does not depend on the runner config: a console spy would otherwise keep counting in the next test.
afterEach(() => {
	vi.restoreAllMocks();
});

describe('formatRemainingText', () => {
	it.each([
		[1, 'in <1 min'],
		[59 * SEC, 'in <1 min'],
		[59_999, 'in <1 min'],
		[60 * SEC, 'in 1 min'],
		[61 * SEC, 'in 2 min'],
		[3 * MIN, 'in 3 min'],
		[59 * MIN, 'in 59 min'],
		[59 * MIN + 59 * SEC, 'in 1 h 00 min'],
		[HOUR, 'in 1 h 00 min'],
		[HOUR + SEC, 'in 1 h 01 min'],
		[2 * HOUR + 5 * MIN, 'in 2 h 05 min'],
		[5 * HOUR + 59 * MIN, 'in 5 h 59 min'],
		[5 * HOUR + 59 * MIN + SEC, 'in 6 h'],
		[6 * HOUR, 'in 6 h'],
		[23 * HOUR, 'in 23 h'],
		[23 * HOUR + 59 * MIN + 59 * SEC, 'in 1 d'],
		[24 * HOUR, 'in 1 d'],
		[24 * HOUR + SEC, 'in 1 d 1 h'],
		[50 * HOUR, 'in 2 d 2 h'],
	])('%i ms reads "%s"', (ms, text) => {
		expect(formatRemainingText(ms)).toBe(text);
	});

	it('says "now" at exactly zero: nothing is over yet', () => {
		expect(formatRemainingText(0)).toBe('now');
	});

	it('turns into the overrun wording once the deadline has passed', () => {
		expect(formatRemainingText(-38 * SEC)).toBe('+38 s over');
		expect(formatRemainingText(-5 * MIN)).toBe('+5 min over');
	});

	it.each([NaN, Infinity, -Infinity])('degrades %s to neutral text with exactly one warning', bad => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(formatRemainingText(bad)).toBe('unknown');
		expect(formatRemainingText(bad)).toBe('unknown');
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]![0])).toContain('formatRemainingText');
		expect(String(warn.mock.calls[0]![0])).toContain(String(bad));
	});

	it('warns about a value that is not a number, and still returns text', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(formatRemainingText('soon' as unknown as number)).toBe('unknown');
		expect(formatRemainingText(null as unknown as number)).toBe('unknown');
		expect(warn).toHaveBeenCalledTimes(2);
	});

	it('does not warn on valid input', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		formatRemainingText(0);
		formatRemainingText(MIN);
		formatRemainingText(-MIN);
		expect(warn).not.toHaveBeenCalled();
	});
});

describe('formatOverrunText', () => {
	it.each([
		[0, '+0 s over'],
		[999, '+0 s over'],
		[SEC, '+1 s over'],
		[38 * SEC, '+38 s over'],
		[59 * SEC, '+59 s over'],
		[59_999, '+59 s over'],
		[60 * SEC, '+1 min over'],
		[61 * SEC, '+1 min over'],
		[5 * MIN, '+5 min over'],
		[59 * MIN + 59 * SEC, '+59 min over'],
		[HOUR, '+1 h 00 min over'],
		[HOUR + 5 * MIN, '+1 h 05 min over'],
		[5 * HOUR + 59 * MIN + 59 * SEC, '+5 h 59 min over'],
		[6 * HOUR, '+6 h over'],
		[6 * HOUR + 59 * MIN, '+6 h over'],
		[24 * HOUR, '+24 h over'],
		[49 * HOUR + 30 * MIN, '+49 h over'],
	])('%i ms reads "%s"', (ms, text) => {
		expect(formatOverrunText(ms)).toBe(text);
	});

	it('treats a negative overrun as none: it is not over, so no warning', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(formatOverrunText(-5 * MIN)).toBe('+0 s over');
		expect(warn).not.toHaveBeenCalled();
	});

	it.each([NaN, Infinity, -Infinity])('degrades %s to neutral text with exactly one warning', bad => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(formatOverrunText(bad)).toBe('unknown');
		expect(formatOverrunText(bad)).toBe('unknown');
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]![0])).toContain('formatOverrunText');
	});
});

describe('formatDurationText', () => {
	it.each([
		[0, '0 s'],
		[499, '0 s'],
		[500, '1 s'],
		[4 * SEC, '4 s'],
		[59 * SEC, '59 s'],
		[59_499, '59 s'],
		[59_500, '1 min'],
		[60 * SEC, '1 min'],
		[10 * MIN, '10 min'],
		[59 * MIN, '59 min'],
		[59 * MIN + 29 * SEC, '59 min'],
		[59 * MIN + 30 * SEC, '1 h 00 min'],
		[HOUR, '1 h 00 min'],
		[HOUR + 5 * MIN, '1 h 05 min'],
		[25 * HOUR, '25 h 00 min'],
	])('%i ms reads "%s"', (ms, text) => {
		expect(formatDurationText(ms)).toBe(text);
	});

	it('warns once for a negative duration (it cannot exist) and reads it as zero', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(formatDurationText(-4 * SEC)).toBe('0 s');
		expect(formatDurationText(-4 * SEC)).toBe('0 s');
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it.each([NaN, Infinity, -Infinity])('degrades %s to neutral text with exactly one warning', bad => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(formatDurationText(bad)).toBe('unknown');
		expect(warn).toHaveBeenCalledTimes(1);
	});
});
