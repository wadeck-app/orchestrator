/**
 * @dsl-view-candidate status: incubating
 *
 * Compact, spaced duration wording as pure functions: the single home of every "<n> <unit>" text of this folder. None reads
 * the clock: the caller passes `now`, so the output only depends on the arguments.
 *
 * - {@link formatCompactDuration}: one unit, approximate; the unit changes at twice its size: "65 s", "2 min", "119 min", "47 h", "2 d".
 * - {@link formatPreciseDuration}: two units, precise: "47 s", "9 min", "3 h", "3 h 20 min", "2 h 05 min", "2 d".
 * - {@link formatElapsed}: a live clock since a start: "7 s", "1 min 5 s", "2 h 05 min", "26 h 00 min".
 * - {@link formatDurationText}: a measured length rounded to the nearest second or minute: "4 s", "10 min", "1 h 05 min".
 * - {@link describeOffset}: "in 3 h" / "<past prefix> 5 min" around a moment, with the caller's own wording for the past and the missing case.
 *
 * The unit words ("s", "min", "h", "d") and the default future prefix "in" are English by design (the text of dsl-ui is English
 * in this style); the past prefix and the missing text are always the caller's. Minutes are padded wherever they sit next to
 * hours ("2 h 05 min", also in {@link formatElapsed}); seconds are never padded ("1 min 5 s").
 *
 * A value that is not a finite number degrades to a neutral text with one development warning (never in a production build,
 * never a throw). Warnings that would embed a changing value are keyed by class (function and type), not by value, so a ticking
 * input cannot grow the set of remembered warnings. A missing moment (null, undefined) is not a mistake: it answers the
 * caller's text, silently.
 */

import { devWarnOnce } from './devWarn.js';

/** What the formatters of a duration answer when the number cannot be read. */
export const UNKNOWN_TEXT = 'unknown';

/** A moment: a Date, an ISO string, epoch milliseconds, or absent. */
export type MomentInput = string | Date | number | null | undefined;

const TWO_DIGITS = (n: number): string => String(n).padStart(2, '0');

/** Hours and minutes with the minutes padded: "1 h 05 min". Shared by every text that shows hours and minutes together. */
export function formatHoursMinutes(totalMinutes: number): string {
	return `${Math.floor(totalMinutes / 60)} h ${TWO_DIGITS(totalMinutes % 60)} min`;
}

/** What a warning says was received: the value for a number, its type otherwise. */
function describeReceived(value: unknown): string {
	if (typeof value === 'number') {
		return String(value);
	}
	if (typeof value === 'string') {
		return `string "${value}"`;
	}
	if (value instanceof Date) {
		return 'an invalid Date';
	}
	return `${typeof value}${value === null ? ' (null)' : ''}`;
}

/** True for a finite number; otherwise writes the warning naming the function and what it received. */
export function isReadableNumber(fn: string, ms: unknown, shownAs: string = `"${UNKNOWN_TEXT}"`): ms is number {
	if (typeof ms === 'number' && Number.isFinite(ms)) {
		return true;
	}
	// A number here is NaN or an infinity (a handful of messages); any other type is keyed by its type, so a changing value cannot grow the set.
	devWarnOnce(
		() => `${fn}: expected a finite number of milliseconds, received ${describeReceived(ms)}; showing ${shownAs}.`,
		typeof ms === 'number' ? undefined : `${fn}.number.${typeof ms}`,
	);
	return false;
}

/**
 * A moment as epoch milliseconds. `undefined` when it is absent (no warning), `null` when it cannot be read (one warning).
 */
function readMoment(fn: string, at: unknown, shownAs: string): number | null | undefined {
	if (at === undefined || at === null) {
		return undefined;
	}
	let ms: number | undefined;
	if (typeof at === 'number') {
		ms = at;
	} else if (typeof at === 'string' || at instanceof Date) {
		ms = new Date(at).getTime();
	}
	if (ms !== undefined && Number.isFinite(ms)) {
		return ms;
	}
	// Keyed by function and type: a ticking list of bad strings warns once, with the first value.
	devWarnOnce(
		() => `${fn}: expected a moment (Date, ISO string or epoch milliseconds), received ${describeReceived(at)}; showing ${shownAs}.`,
		`${fn}.moment.${at instanceof Date ? 'Date' : typeof at}`,
	);
	return null;
}

/**
 * One unit, approximate: "65 s", "2 min", "119 min", "47 h", "2 d". The unit changes at twice its own size, not at one:
 * switching at 60 would turn 65 seconds into "1 min" and throw away the detail a countdown is read for. Absolute value.
 */
export function formatCompactDuration(ms: number): string {
	if (!isReadableNumber('formatCompactDuration', ms)) {
		return UNKNOWN_TEXT;
	}
	const s = Math.round(Math.abs(ms) / 1000);
	if (s < 120) {
		return `${s} s`;
	}
	const m = Math.round(s / 60);
	if (m < 120) {
		return `${m} min`;
	}
	const h = Math.round(m / 60);
	return h < 48 ? `${h} h` : `${Math.round(h / 24)} d`;
}

/**
 * Two units where the second carries information: "47 s", "9 min", "3 h 20 min". A zero remainder is dropped ("3 h", never
 * "3 h 0 min"); minutes are padded next to hours ("2 h 05 min", as the ETA texts do). From a day only whole days: "2 d".
 * Absolute value.
 */
export function formatPreciseDuration(ms: number): string {
	if (!isReadableNumber('formatPreciseDuration', ms)) {
		return UNKNOWN_TEXT;
	}
	const s = Math.round(Math.abs(ms) / 1000);
	if (s < 60) {
		return `${s} s`;
	}
	const m = Math.floor(s / 60);
	if (m < 60) {
		return `${m} min`;
	}
	const h = Math.floor(m / 60);
	if (h < 24) {
		return m % 60 === 0 ? `${h} h` : formatHoursMinutes(m);
	}
	return `${Math.round(h / 24)} d`;
}

/**
 * Time elapsed since `start`, as a live clock: "7 s", "1 min 5 s", "59 min 59 s", "2 h 13 min", "2 h 05 min", "26 h 00 min". Rounded down.
 * A start in the future (clock skew) reads "0 s" rather than counting backwards. A missing start answers `fallback`, silently;
 * a start that cannot be read, or a `now` that is not a finite number, answers `fallback` with one warning.
 */
export function formatElapsed(start: MomentInput, now: number, fallback = '-'): string {
	const shownAs = `"${fallback}"`;
	if (!isReadableNumber('formatElapsed (now)', now, shownAs)) {
		return fallback;
	}
	const startMs = readMoment('formatElapsed', start, shownAs);
	if (typeof startMs !== 'number') {
		return fallback;
	}
	const s = Math.max(0, Math.floor((now - startMs) / 1000));
	if (s < 60) {
		return `${s} s`;
	}
	const m = Math.floor(s / 60);
	return m < 60 ? `${m} min ${s % 60} s` : formatHoursMinutes(m);
}

/** How {@link describeOffset} words its answer. The past prefix and the missing text have no default: the caller owns the vocabulary. */
export interface OffsetWords {
	/** Keep the second unit ({@link formatPreciseDuration}) instead of one approximate unit ({@link formatCompactDuration}). */
	precise?: boolean;
	/** Before a moment that is ahead of `now`, or exactly now. Default "in". */
	futurePrefix?: string;
	/** Before a moment already past, e.g. "late by". Required. */
	pastPrefix: string;
	/** Answer for an absent or unreadable moment. Required. */
	missing: string;
}

/**
 * How far off a moment is: "in 3 h", "<pastPrefix> 5 min". The past wording means "already passed by at least half a second",
 * i.e. by an amount that reads at least "1 s": a moment exactly at `now`, or less than 500 ms past, reads as future ("in 0 s")
 * rather than "<pastPrefix> 0 s". An absent moment answers `missing` silently; an unreadable moment, or a `now` that is not a
 * finite number, answers `missing` with one warning. `words` is checked too: if it is not an object with a text `pastPrefix`
 * and `missing` (and a text `futurePrefix` when given), there is one warning and the answer is its `missing` text when that is
 * text, "unknown" otherwise; it never throws.
 */
export function describeOffset(at: MomentInput, now: number, words: OffsetWords): string {
	const given = words as Partial<OffsetWords> | null | undefined;
	const missing = typeof given?.missing === 'string' ? given.missing : UNKNOWN_TEXT;
	if (
		typeof given !== 'object' ||
		given === null ||
		typeof given.missing !== 'string' ||
		typeof given.pastPrefix !== 'string' ||
		(given.futurePrefix !== undefined && typeof given.futurePrefix !== 'string')
	) {
		devWarnOnce(
			() => `describeOffset: words must be { pastPrefix: text, missing: text, futurePrefix?: text, precise?: boolean }, received ${describeReceived(words)}; showing "${missing}".`,
			'describeOffset.words',
		);
		return missing;
	}
	const shownAs = `"${missing}"`;
	if (!isReadableNumber('describeOffset (now)', now, shownAs)) {
		return missing;
	}
	const atMs = readMoment('describeOffset', at, shownAs);
	if (typeof atMs !== 'number') {
		return missing;
	}
	const format = given.precise === true ? formatPreciseDuration : formatCompactDuration;
	const remaining = atMs - now;
	return remaining > -500 ? `${given.futurePrefix ?? 'in'} ${format(Math.max(0, remaining))}` : `${given.pastPrefix} ${format(-remaining)}`;
}

/**
 * A measured length, rounded to the nearest second, minute: "4 s", "10 min", "1 h 05 min". A negative length cannot
 * exist: one warning, and it reads as zero.
 */
export function formatDurationText(ms: number): string {
	if (!isReadableNumber('formatDurationText', ms)) {
		return UNKNOWN_TEXT;
	}
	if (ms < 0) {
		// Keyed: a ticking negative value would otherwise add one remembered message per distinct value.
		devWarnOnce(() => `formatDurationText: a duration cannot be negative, received ${ms}; showing "0 s".`, 'durationText.negative');
	}
	const seconds = Math.round(Math.max(0, ms) / 1000);
	if (seconds < 60) {
		return `${seconds} s`;
	}
	const minutes = Math.round(seconds / 60);
	return minutes < 60 ? `${minutes} min` : formatHoursMinutes(minutes);
}
