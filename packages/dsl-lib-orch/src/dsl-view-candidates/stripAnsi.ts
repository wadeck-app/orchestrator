/**
 * @dsl-view-candidate status: incubating
 *
 * Removes terminal escape sequences (colours, cursor and erase codes, OSC strings, short ESC sequences) from a line of text,
 * for a pane that paints with its own palette. Pure: no DOM, no state. A carriage return is left alone. A sequence that was cut
 * (a line ending in the middle of one) is removed up to the end of the line, never left as visible garbage.
 */
const ESCAPE_SEQUENCE_RE = new RegExp([
	// OSC / DCS / SOS / PM / APC string, ended by BEL or ST (ESC \), or when it was cut: by the end of the line or by the ESC of the
	// next sequence (left for the branches below, so that "ESC ] 0;title ESC [ 31 m" does not leave "0;title" on screen).
	'\\u001b[\\]PX^_][^\\u0007\\u001b]*(?:\\u0007|\\u001b\\\\|(?=\\u001b)|$)',
	// CSI: ESC [ parameters, intermediates, final byte. The final byte is optional: a sequence cut after its parameters ("ESC [ 3") goes
	// whole, instead of the generic branch below taking "ESC [" and leaving "3" on screen.
	'\\u001b\\[[0-?]*[ -/]*[@-~]?',
	// Any other ESC sequence: intermediates then a final byte.
	'\\u001b[ -/]*[0-~]',
	// An ESC that starts nothing (alone, or after a truncated sequence).
	'\\u001b',
].join('|'), 'g');

/** The text without its escape sequences. A value that is not text (undefined, a number...) gives an empty string: the caller decides what to warn about. */
export function stripAnsi(text: string): string {
	return typeof text === 'string' ? text.replace(ESCAPE_SEQUENCE_RE, '') : '';
}
