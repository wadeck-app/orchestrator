/**
 * @dsl-view-candidate status: incubating
 *
 * Development-time warnings, nothing in a production build. Shared by every candidate of this folder. Stand-in for dsl-ui's
 * `reportAuthoringMistake`, which is not exported from the package: on adoption, replace the body of these functions (or their
 * call sites) with it.
 *
 * The message is a function so that the string is only built in development: a production build pays for no template literal.
 */

// `process` is replaced statically by every bundler (and defined by Node); the exact expression is what lets a production
// build drop the calls.
declare const process: { env: { NODE_ENV?: string } };

/** The text of a warning, or a function that builds it (called only when warnings are enabled). */
export type WarnMessage = string | (() => string);

const warned = new Set<string>();

/** Forgets which messages `devWarnOnce` already wrote: for tests, so each one starts from a clean slate. */
export function resetDevWarnings(): void {
	warned.clear();
}

/** Writes the warning, every time it is called. Development and test builds only. */
export function devWarn(message: WarnMessage): void {
	if (process.env.NODE_ENV === 'production') {
		return;
	}
	console.warn(typeof message === 'function' ? message() : message);
}

/**
 * Writes the warning once per distinct message, or, when a `key` is given, once per key: a warning whose text embeds a value
 * that keeps changing (a ticking input) passes a stable key, so the set of remembered warnings stays bounded and the message
 * is not even built again. Development and test builds only.
 */
export function devWarnOnce(message: WarnMessage, key?: string): void {
	if (process.env.NODE_ENV === 'production') {
		return;
	}
	if (key !== undefined) {
		if (warned.has(key)) {
			return;
		}
		warned.add(key);
		console.warn(typeof message === 'function' ? message() : message);
		return;
	}
	const text = typeof message === 'function' ? message() : message;
	if (warned.has(text)) {
		return;
	}
	warned.add(text);
	console.warn(text);
}
