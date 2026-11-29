import { describe, expect, it } from 'vitest';
import { stripAnsi } from './stripAnsi.js';

const ESC = '\u001b';
const BACKSLASH = String.fromCharCode(92);

describe('stripAnsi', () => {
	it('leaves plain text, an empty string and non-ASCII text alone', () => {
		expect(stripAnsi('plain text')).toBe('plain text');
		expect(stripAnsi('')).toBe('');
		// Written as escapes: the repository keeps accented characters and symbols out of its sources.
		const text = ['h', String.fromCharCode(0xe9), 'llo ', String.fromCharCode(0x2713), ' ', String.fromCharCode(0x65e5, 0x672c)].join('');
		expect(stripAnsi(text)).toBe(text);
	});

	it('removes colour sequences around the text', () => {
		expect(stripAnsi(`${ESC}[90m${ESC}[2m(client)${ESC}[22m${ESC}[39m text`)).toBe('(client) text');
		expect(stripAnsi(`${ESC}[38;2;10;20;30mrgb${ESC}[0m`)).toBe('rgb');
	});

	it('removes cursor and erase codes (private parameters, intermediates)', () => {
		expect(stripAnsi(`a${ESC}[2Kb${ESC}[1;1Hc${ESC}[?25ld`)).toBe('abcd');
		expect(stripAnsi(`a${ESC}[1 qb`)).toBe('ab');
	});

	it('removes OSC strings ended by BEL or by ST, and keeps the text after them', () => {
		expect(stripAnsi(`${ESC}]0;window title\u0007after`)).toBe('after');
		const ST = `${ESC}${BACKSLASH}`;
		expect(stripAnsi(`${ESC}]8;;https://example.test${ST}link${ESC}]8;;${ST}`)).toBe('link');
	});

	it('removes short two-character ESC sequences', () => {
		expect(stripAnsi(`a${ESC}7b${ESC}8c${ESC}Md`)).toBe('abcd');
	});

	it('leaves the carriage return and the tab alone', () => {
		expect(stripAnsi(`50%\r${ESC}[K100%\t`)).toBe('50%\r100%\t');
	});

	describe('malformed or truncated sequences', () => {
		it('removes an ESC that is the whole line, or the last character', () => {
			expect(stripAnsi(ESC)).toBe('');
			expect(stripAnsi(`text${ESC}`)).toBe('text');
		});

		it('removes a CSI cut before its final byte, without eating the text before it', () => {
			// "ESC [ 3 1" has no final byte: all of it goes (no "31" left on screen), the text before stays.
			expect(stripAnsi(`before${ESC}[31`)).toBe('before');
			expect(stripAnsi(`before${ESC}[`)).toBe('before');
			expect(stripAnsi(`before${ESC}[38;2;10`)).toBe('before');
			expect(stripAnsi(`before${ESC}[3 `)).toBe('before');
		});

		it('removes an OSC string with no terminator up to the end of the line', () => {
			expect(stripAnsi(`before${ESC}]0;title never closed`)).toBe('before');
		});

		it('does not swallow the next sequence when an OSC is cut by a new ESC', () => {
			expect(stripAnsi(`${ESC}]0;title${ESC}[31mred${ESC}[0m`)).toBe('red');
		});

		it('never leaves an ESC byte behind, whatever follows it', () => {
			const tails = ['', '[', '[;', '[999999', ']', ']0', '(', '(B', 'P', BACKSLASH, ' ', '\u0000', String.fromCharCode(0xe9), ESC, `${ESC}${ESC}[`];
			for (const tail of tails) {
				expect(stripAnsi(`x${ESC}${tail}y`)).not.toContain(ESC);
				expect(stripAnsi(`x${ESC}${tail}`)).not.toContain(ESC);
			}
		});

		it('removes very long adversarial inputs completely (a run that would hang a backtracking pattern ends the test by its timeout, not by a clock in the test)', () => {
			const ones = '1;'.repeat(50_000);
			expect(stripAnsi(ESC + '[' + ones)).toBe('');
			expect(stripAnsi('a' + ESC + '[' + ones + 'm' + 'b')).toBe('ab');
			expect(stripAnsi(ESC.repeat(100_000))).toBe('');
			expect(stripAnsi((ESC + ']0;' + 'x'.repeat(100_000)))).toBe('');
			// A letter right after "ESC [" would be read as the final byte of that sequence (correctly): a newline ends it.
			expect(stripAnsi((ESC + '[').repeat(30_000) + String.fromCharCode(10) + 'end')).toBe(String.fromCharCode(10) + 'end');
		});
	});

	it('returns an empty string for a value that is not text, instead of throwing', () => {
		expect(stripAnsi(undefined as unknown as string)).toBe('');
		expect(stripAnsi(42 as unknown as string)).toBe('');
		expect(stripAnsi(null as unknown as string)).toBe('');
	});

	it('does not keep state between calls (global regex lastIndex)', () => {
		const line = `${ESC}[31mred${ESC}[0m`;
		expect(stripAnsi(line)).toBe('red');
		expect(stripAnsi(line)).toBe('red');
	});
});
