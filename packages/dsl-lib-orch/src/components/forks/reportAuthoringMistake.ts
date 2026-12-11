/**
 * Stand-in for dsl-ui's `reportAuthoringMistake` (utils/devDiagnostics), which the package does not export. Shared by the
 * three dsl-view candidates of this folder (FloatingStack, KeyValueRowsField, TagsCombobox). On adoption, delete this file and
 * import the dsl-ui function instead: same signature, same behaviour (development and test builds only, once per message).
 */

// `process` is replaced statically by every bundler (and defined by Node); the exact expression is what lets a production
// build drop the call.
declare const process: { env: { NODE_ENV?: string } };

const reported = new Set<string>();

/** Forgets which messages were already written: for tests, so each one starts from a clean slate. */
export function resetAuthoringMistakes(): void {
	reported.clear();
}

/** Writes the warning once per distinct message. Nothing in a production build. */
export function reportAuthoringMistake(message: string, log: (message: string) => void = console.warn): void {
	if (process.env.NODE_ENV === 'production') {
		return;
	}
	if (reported.has(message)) {
		return;
	}
	reported.add(message);
	log(message);
}
