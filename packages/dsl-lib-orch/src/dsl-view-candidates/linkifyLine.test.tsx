import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetReportedMessages } from '@dsl-ui/components/dev/reportOnce.js';
import { LogPane, type LogPaneProps } from './LogPane.js';
import { linkifyLine } from './linkifyLine.js';

/*
 * What this file cannot verify: how the links and the marks look (colours, underline), and that a click opens a tab (jsdom navigates nowhere).
 * Only the elements and their attributes are asserted.
 */

beforeEach(() => {
	resetReportedMessages();
});

const MARK_CLASS = 'rounded-sm bg-warning/40 text-content';
const ACTIVE_MARK_CLASS = 'rounded-sm bg-primary font-semibold text-on-primary underline decoration-2 underline-offset-2';

const getLog = (): HTMLElement => screen.getByRole('log');
const rowsText = (): string[] => Array.from(getLog().querySelectorAll('[data-log-line]')).map(r => r.textContent ?? '');
const links = (): HTMLAnchorElement[] => Array.from(getLog().querySelectorAll('a'));
const marks = (): HTMLElement[] => Array.from(getLog().querySelectorAll('mark'));
const markTexts = (): Array<string | null> => marks().map(m => m.textContent);
const activeMarks = (): HTMLElement[] => marks().filter(m => m.getAttribute('data-active') === 'true');

function renderLinked(lines: string[], props: Partial<LogPaneProps> = {}) {
	return render(<LogPane lines={lines} renderLineText={linkifyLine} {...props} />);
}

describe('linkifyLine: links', () => {
	it('turns http and https URLs into links that open in a new tab and give nothing to the opened page', () => {
		renderLinked(['see https://example.com/a?b=1 and HTTP://example.org/x now']);
		expect(links().map(a => a.getAttribute('href'))).toEqual(['https://example.com/a?b=1', 'http://example.org/x']);
		for (const a of links()) {
			expect(a).toHaveAttribute('target', '_blank');
			expect(a).toHaveAttribute('rel', 'noopener noreferrer');
		}
		expect(rowsText()).toEqual(['see https://example.com/a?b=1 and HTTP://example.org/x now']);
	});

	it('leaves out the punctuation that ends a sentence', () => {
		renderLinked(['(see https://example.com/a).']);
		expect(links().map(a => a.getAttribute('href'))).toEqual(['https://example.com/a']);
		expect(rowsText()).toEqual(['(see https://example.com/a).']);
	});

	it('does not link javascript:, data:, file: or anything that is not http(s), and never as HTML', () => {
		renderLinked(['javascript:alert(1)', 'click javascript://example.com/%0Aalert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd', 'ftp://example.com', '<a href="https://x.test">x</a>']);
		expect(links().map(a => a.getAttribute('href'))).toEqual(['https://x.test/']);
		expect(rowsText()[5]).toBe('<a href="https://x.test">x</a>');
		expect(getLog().querySelectorAll('b')).toHaveLength(0);
	});

	it('does not link what the URL parser refuses', () => {
		renderLinked(['http://', 'https://:80']);
		expect(links()).toHaveLength(0);
		expect(rowsText()).toEqual(['http://', 'https://:80']);
	});

	it('answers on a line made of a very long run of dots, with the text unchanged', () => {
		const dots = '.'.repeat(50_000);
		const lines = [`https://x${dots}a`, `see https://x${dots}`, `https://x${dots}a${dots}`];
		renderLinked(lines);
		// What the pane shows is what it was given, link or not.
		expect(rowsText()).toEqual(lines);
		// The trailing dots are not part of the address.
		expect(links().map(a => a.textContent)).toContain('https://x');
	});
});

describe('linkifyLine: the highlight', () => {
	it('composes with the highlight through the ranges: a match inside a link', () => {
		renderLinked(['open https://example.com/docs now'], { search: 'external', query: 'example', activeMatch: 0 });
		expect(links()).toHaveLength(1);
		expect(links()[0].querySelectorAll('mark')).toHaveLength(1);
		expect(links()[0].querySelector('mark')).toHaveAttribute('data-active', 'true');
		expect(links()[0].querySelector('mark')?.textContent).toBe('example');
		expect(links()[0].textContent).toBe('https://example.com/docs');
		expect(rowsText()).toEqual(['open https://example.com/docs now']);
	});

	it('keeps the classes of the default marks, and flags only the active one', () => {
		renderLinked(['https://a.test x x'], { search: 'external', query: 'x', activeMatch: 1 });
		expect(marks().map(m => m.className)).toEqual([MARK_CLASS, ACTIVE_MARK_CLASS]);
		expect(activeMarks()).toHaveLength(1);
	});

	it('draws a match that crosses the edge of a link in two pieces: both are active, only the first is "current"', () => {
		renderLinked(['go https://a.test/x now'], { search: 'external', query: 'go https://a', activeMatch: 0 });
		expect(links()).toHaveLength(1);
		expect(markTexts().join('')).toBe('go https://a');
		expect(links()[0].textContent).toBe('https://a.test/x');
		expect(rowsText()).toEqual(['go https://a.test/x now']);
		expect(activeMarks()).toHaveLength(2);
		const current = marks().filter(m => m.getAttribute('aria-current') === 'true');
		expect(current).toHaveLength(1);
		// The first piece in the document is the one the pane scrolls to, and the one that is "current".
		expect(current[0]).toBe(activeMarks()[0]);
		expect(current[0].textContent).toBe('go ');
	});
});
