import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	UNKNOWN_TEXT,
	describeOffset,
	formatCompactDuration,
	formatDurationText,
	formatElapsed,
	formatPreciseDuration,
} from './durationText.js';
import { resetDevWarnings } from './devWarn.js';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-09-19T12:00:00.000Z');

beforeEach(() => {
	resetDevWarnings();
});

// Restores its spies itself, so it does not depend on the runner config.
afterEach(() => {
	vi.restoreAllMocks();
});

describe('formatCompactDuration', () => {
	it.each([
		[0, '0 s'],
		[59 * SEC, '59 s'],
		[60 * SEC, '60 s'],
		[61 * SEC, '61 s'],
		[65 * SEC, '65 s'],
		[119 * SEC, '119 s'],
		[120 * SEC, '2 min'],
		[119 * MIN, '119 min'],
		[120 * MIN, '2 h'],
		[HOUR, '60 min'],
		[24 * HOUR + SEC, '24 h'],
		[47 * HOUR, '47 h'],
		[48 * HOUR, '2 d'],
		[14 * DAY, '14 d'],
	])('%i ms reads "%s"', (ms, text) => {
		expect(formatCompactDuration(ms)).toBe(text);
	});

	it('uses the absolute value of a negative duration, without a warning', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(formatCompactDuration(-65 * SEC)).toBe('65 s');
		expect(warn).not.toHaveBeenCalled();
	});

	it.each([NaN, Infinity, -Infinity, 'x' as unknown as number, null as unknown as number, undefined as unknown as number])(
		'degrades %s to the neutral text with exactly one warning',
		bad => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			expect(formatCompactDuration(bad)).toBe(UNKNOWN_TEXT);
			expect(formatCompactDuration(bad)).toBe(UNKNOWN_TEXT);
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]![0])).toContain('formatCompactDuration');
		},
	);
});

describe('formatPreciseDuration', () => {
	it.each([
		[0, '0 s'],
		[47 * SEC, '47 s'],
		[59 * SEC, '59 s'],
		[60 * SEC, '1 min'],
		[9 * MIN, '9 min'],
		[59 * MIN + 59 * SEC, '59 min'],
		[HOUR, '1 h'],
		[3 * HOUR, '3 h'],
		[3 * HOUR + 20 * MIN, '3 h 20 min'],
		// Minutes are padded once an hour is shown, as etaText does.
		[2 * HOUR + 5 * MIN, '2 h 05 min'],
		[23 * HOUR + 59 * MIN, '23 h 59 min'],
		[24 * HOUR, '1 d'],
		[2 * DAY + 5 * HOUR, '2 d'],
	])('%i ms reads "%s"', (ms, text) => {
		expect(formatPreciseDuration(ms)).toBe(text);
	});

	it('uses the absolute value of a negative duration', () => {
		expect(formatPreciseDuration(-(3 * HOUR + 20 * MIN))).toBe('3 h 20 min');
	});

	it.each([NaN, Infinity, 'x' as unknown as number])('degrades %s to the neutral text with one warning', bad => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(formatPreciseDuration(bad)).toBe(UNKNOWN_TEXT);
		expect(formatPreciseDuration(bad)).toBe(UNKNOWN_TEXT);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]![0])).toContain('formatPreciseDuration');
	});
});

describe('formatElapsed', () => {
	it.each([
		[NOW, '0 s'],
		[NOW - 7 * SEC, '7 s'],
		[NOW - 59 * SEC, '59 s'],
		[NOW - 60 * SEC, '1 min 0 s'],
		[NOW - 65 * SEC, '1 min 5 s'],
		[NOW - 59 * MIN - 59 * SEC, '59 min 59 s'],
		[NOW - HOUR, '1 h 00 min'],
		[NOW - 2 * HOUR - 5 * MIN, '2 h 05 min'],
		[NOW - 2 * HOUR - 13 * MIN, '2 h 13 min'],
		[NOW - 26 * HOUR, '26 h 00 min'],
	])('start %i reads "%s"', (start, text) => {
		expect(formatElapsed(start, NOW)).toBe(text);
	});

	it('accepts an ISO string, a Date and epoch millis alike', () => {
		const expected = '1 min 5 s';
		expect(formatElapsed('2026-09-19T11:58:55.000Z', NOW)).toBe(expected);
		expect(formatElapsed(new Date('2026-09-19T11:58:55.000Z'), NOW)).toBe(expected);
		expect(formatElapsed(NOW - 65 * SEC, NOW)).toBe(expected);
	});

	it('clamps a start in the future to zero rather than counting backwards', () => {
		expect(formatElapsed(NOW + 5 * MIN, NOW)).toBe('0 s');
	});

	it('answers the fallback for a missing start, without a warning', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(formatElapsed(undefined, NOW)).toBe('-');
		expect(formatElapsed(null, NOW)).toBe('-');
		expect(formatElapsed(null, NOW, 'n/a')).toBe('n/a');
		expect(warn).not.toHaveBeenCalled();
	});

	it.each(['not a date', '', new Date('nope'), NaN, Infinity, {} as unknown as number])(
		'answers the fallback for the unreadable start %s, with exactly one warning',
		bad => {
			const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
			expect(formatElapsed(bad, NOW, '?')).toBe('?');
			expect(formatElapsed(bad, NOW, '?')).toBe('?');
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]![0])).toContain('formatElapsed');
		},
	);

	it('answers the fallback and warns when now is not a finite number', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(formatElapsed(NOW, NaN, '?')).toBe('?');
		expect(warn).toHaveBeenCalledTimes(1);
	});
});

describe('describeOffset', () => {
	const words = { pastPrefix: 'late by', missing: 'none' };

	it('prefixes a future moment with "in" by default', () => {
		expect(describeOffset(NOW + 3 * HOUR, NOW, words)).toBe('in 3 h');
		expect(describeOffset(NOW + 65 * SEC, NOW, words)).toBe('in 65 s');
	});

	it('uses the caller wording for the past prefix', () => {
		expect(describeOffset(NOW - 5 * MIN, NOW, words)).toBe('late by 5 min');
	});

	it('lets the caller replace the future prefix', () => {
		expect(describeOffset(NOW + 3 * HOUR, NOW, { ...words, futurePrefix: 'dans' })).toBe('dans 3 h');
	});

	it('is precise on request', () => {
		expect(describeOffset(NOW + 3 * HOUR + 20 * MIN, NOW, { ...words, precise: true })).toBe('in 3 h 20 min');
		expect(describeOffset(NOW - 2 * HOUR - 5 * MIN, NOW, { ...words, precise: true })).toBe('late by 2 h 05 min');
		expect(describeOffset(NOW + 3 * HOUR + 20 * MIN, NOW, words)).toBe('in 3 h');
	});

	it('reads exactly now as future, never as past', () => {
		expect(describeOffset(NOW, NOW, words)).toBe('in 0 s');
	});

	it('accepts a string and a Date', () => {
		expect(describeOffset('2026-09-19T15:00:00.000Z', NOW, words)).toBe('in 3 h');
		expect(describeOffset(new Date(NOW + 3 * HOUR), NOW, words)).toBe('in 3 h');
	});

	it('answers the caller "missing" text for an absent moment, without a warning', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(describeOffset(undefined, NOW, words)).toBe('none');
		expect(describeOffset(null, NOW, words)).toBe('none');
		expect(warn).not.toHaveBeenCalled();
	});

	it.each(['not a date', NaN, Infinity])('answers the "missing" text for the unreadable moment %s, with one warning', bad => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(describeOffset(bad, NOW, words)).toBe('none');
		expect(describeOffset(bad, NOW, words)).toBe('none');
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]![0])).toContain('describeOffset');
	});

	it('answers the "missing" text and warns when now is not a finite number', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		expect(describeOffset(NOW, NaN, words)).toBe('none');
		expect(warn).toHaveBeenCalledTimes(1);
	});
});

describe('rounding boundaries', () => {
	it.each([
		[59_499, '59 s'],
		[59_500, '60 s'],
		[119_499, '119 s'],
		[119_500, '2 min'],
		[47 * HOUR + 29 * MIN, '47 h'],
		[47 * HOUR + 30 * MIN, '2 d'],
	])('formatCompactDuration(%i) reads "%s"', (ms, text) => {
		expect(formatCompactDuration(ms)).toBe(text);
	});

	it.each([
		[59_499, '59 s'],
		[59_500, '1 min'],
		[3_599_499, '59 min'],
		[3_599_500, '1 h'],
		// Minutes are floored, so the 30 s of a 23 h 59 min 30 s are dropped; only the rounding of the whole seconds can carry.
		[23 * HOUR + 59 * MIN + 30_000, '23 h 59 min'],
		[DAY - 500, '1 d'],
		[DAY - 501, '23 h 59 min'],
	])('formatPreciseDuration(%i) reads "%s"', (ms, text) => {
		expect(formatPreciseDuration(ms)).toBe(text);
	});
});

describe('describeOffset around now', () => {
	const words = { pastPrefix: 'late by', missing: 'none' };

	// A moment less than half a second past would round to "0 s": the past wording would then say "late by 0 s".
	it.each([1, 100, 499])('a moment %i ms past is not yet "past": it reads as future "in 0 s"', ms => {
		expect(describeOffset(NOW - ms, NOW, words)).toBe('in 0 s');
		expect(describeOffset(NOW - ms, NOW, { ...words, precise: true })).toBe('in 0 s');
	});

	it.each([500, 999, 1000])('a moment %i ms past is past, and never reads "0 s"', ms => {
		expect(describeOffset(NOW - ms, NOW, words)).toBe('late by 1 s');
	});
});

describe('describeOffset with unusable words', () => {
	it.each([
		[undefined, UNKNOWN_TEXT],
		[null, UNKNOWN_TEXT],
		['late', UNKNOWN_TEXT],
		[{}, UNKNOWN_TEXT],
		[{ pastPrefix: 'late by' }, UNKNOWN_TEXT],
		[{ missing: 'none' }, 'none'],
		[{ pastPrefix: 3, missing: 'none' }, 'none'],
		[{ pastPrefix: 'late by', missing: 'none', futurePrefix: 3 }, 'none'],
	])('does not throw for words %j: answers "%s" and warns exactly once', (bad, expected) => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const words = bad as unknown as Parameters<typeof describeOffset>[2];
		expect(describeOffset(NOW + HOUR, NOW, words)).toBe(expected);
		expect(describeOffset(NOW - HOUR, NOW, words)).toBe(expected);
		expect(describeOffset(undefined, NOW, words)).toBe(expected);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]![0])).toContain('describeOffset');
	});
});

describe('warnings are keyed by class, not by value', () => {
	it('a ticking negative duration warns once, whatever the values', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		for (let i = 1; i <= 50; i++) {
			expect(formatDurationText(-i * SEC)).toBe('0 s');
		}
		expect(warn).toHaveBeenCalledTimes(1);
	});

	it('many distinct unreadable date strings warn once per function', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		for (let i = 0; i < 20; i++) {
			formatElapsed(`not a date ${i}`, NOW);
		}
		expect(warn).toHaveBeenCalledTimes(1);
		formatElapsed(NaN, NOW);
		expect(warn).toHaveBeenCalledTimes(2);
	});
});

// The boundary table of formatDurationText lives in etaText.test.ts (0, 499/500 ms, 59_499/59_500 ms, 59 min 30 s, 25 h): not repeated here.
describe('formatDurationText', () => {
	it('is the very same function etaText re-exports', async () => {
		const eta = await import('./etaText.js');
		expect(eta.formatDurationText).toBe(formatDurationText);
		expect(eta.UNKNOWN_TEXT).toBe(UNKNOWN_TEXT);
	});

	// Rows not in etaText.test.ts: the rounding carries into the next unit.
	it.each([
		[119_499, '2 min'],
		[119_500, '2 min'],
		[3_599_499, '1 h 00 min'],
		[3_599_500, '1 h 00 min'],
		[47.5 * HOUR, '47 h 30 min'],
	])('%i ms reads "%s"', (ms, text) => {
		expect(formatDurationText(ms)).toBe(text);
	});
});
