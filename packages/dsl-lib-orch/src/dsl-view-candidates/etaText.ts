/**
 * @dsl-view-candidate status: incubating
 *
 * Neutral wording for "how long until" and "how long past" a deadline, as pure functions of milliseconds. The caller
 * subtracts: pass `deadline - now`, never read the clock here, so the output only depends on the arguments.
 *
 * - {@link formatRemainingText}: "in <1 min", "in 3 min", "in 2 h 05 min", "in 14 h", "in 1 d 2 h"; "now" at exactly zero;
 *   the overrun wording once negative.
 * - {@link formatOverrunText}: "+38 s over", "+5 min over", "+1 h 05 min over", "+7 h over".
 * - {@link formatDurationText}: "4 s", "10 min", "1 h 05 min" (a measured length, to build "usual up to ..." in the caller). Defined in durationText.ts, re-exported here.
 *
 * A value that is not a finite number degrades to "unknown" with one development warning per distinct message (never in a
 * production build, never a throw).
 */

import { UNKNOWN_TEXT, formatDurationText, formatHoursMinutes, isReadableNumber } from './durationText.js';

export { UNKNOWN_TEXT, formatDurationText };

/**
 * Time left until a deadline. `msUntil` is `deadline - now`.
 *
 * Under a minute: "in <1 min". Up to an hour: whole minutes rounded up ("in 1 min" at exactly 60 s, "in 2 min" at 61 s).
 * Up to six hours: "in 2 h 05 min". Then whole hours rounded up ("in 14 h"), and from a day "in 1 d" / "in 1 d 2 h".
 * Exactly zero reads "now"; below zero the deadline has passed and the overrun wording takes over.
 */
export function formatRemainingText(msUntil: number): string {
	if (!isReadableNumber('formatRemainingText', msUntil)) {
		return UNKNOWN_TEXT;
	}
	if (msUntil === 0) {
		return 'now';
	}
	if (msUntil < 0) {
		return formatOverrunText(-msUntil);
	}
	if (msUntil < 60_000) {
		return 'in <1 min';
	}
	const minutes = Math.ceil(msUntil / 60_000);
	if (minutes < 60) {
		return `in ${minutes} min`;
	}
	if (minutes < 360) {
		return `in ${formatHoursMinutes(minutes)}`;
	}
	const hours = Math.ceil(minutes / 60);
	if (hours < 24) {
		return `in ${hours} h`;
	}
	const days = Math.floor(hours / 24);
	return hours % 24 === 0 ? `in ${days} d` : `in ${days} d ${hours % 24} h`;
}

/**
 * How long past a deadline, rounded down: "+38 s over" under a minute, "+5 min over" up to an hour, "+1 h 05 min over" up
 * to six hours, then whole hours ("+7 h over"). A negative value means "not over": it reads as zero, without a warning.
 */
export function formatOverrunText(msOver: number): string {
	if (!isReadableNumber('formatOverrunText', msOver)) {
		return UNKNOWN_TEXT;
	}
	const ms = Math.max(0, msOver);
	if (ms < 60_000) {
		return `+${Math.floor(ms / 1000)} s over`;
	}
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 60) {
		return `+${minutes} min over`;
	}
	if (minutes < 360) {
		return `+${formatHoursMinutes(minutes)} over`;
	}
	return `+${Math.floor(minutes / 60)} h over`;
}

