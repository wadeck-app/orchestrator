import React, { useEffect, useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDevWarnings } from './devWarn.js';
import { LogPane, type LogPaneProps } from './LogPane.js';
import * as stripAnsiModule from './stripAnsi.js';

/*
 * What this file cannot verify (jsdom has no layout, no scrolling, no focus ring, no CSS):
 * - Real scrolling: scrollTop / scrollHeight / clientHeight are defined on the element by `stubScroll`, so the follow and pause logic is tested
 *   against the numbers the browser would report, not against a browser that computes them. A scroll event is sent by hand.
 * - That `calc(100vh - x)` really fills the viewport, that the pane overflows and scrolls, that `scrollIntoView` brings the line into view.
 * - How the theme tokens and the highlight colours look in light and dark (see the stories).
 * - Screen reader output (the live region, the status message): only the attributes are asserted.
 * - Speed with thousands of lines.
 */

beforeEach(() => {
	resetDevWarnings();
});

// Restores its spies itself, so it does not depend on the runner config.
afterEach(() => {
	vi.restoreAllMocks();
	// jsdom has no scrollIntoView: a test that needs one defines it on the prototype, and it must not leak into the next.
	delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

function spyWarn() {
	return vi.spyOn(console, 'warn').mockImplementation(() => {});
}

/** The warnings of the component only (React and libraries may have their own). */
function paneWarnings(spy: ReturnType<typeof spyWarn>): string[] {
	return spy.mock.calls.map(c => String(c[0])).filter(m => m.startsWith('LogPane:'));
}

interface ScrollState {
	scrollTop: number;
	scrollHeight: number;
	clientHeight: number;
}

/** jsdom does not lay anything out: gives the element the numbers a browser would, and records what the component writes to scrollTop. */
function stubScroll(el: HTMLElement, init: Partial<ScrollState> & { scrollHeight: number; clientHeight: number }): ScrollState {
	const state: ScrollState = { scrollTop: 0, ...init };
	Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => state.scrollHeight });
	Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => state.clientHeight });
	Object.defineProperty(el, 'scrollTop', {
		configurable: true,
		get: () => state.scrollTop,
		set: (v: number) => {
			state.scrollTop = v;
		},
	});
	return state;
}

/** Rows 20px tall, in the order of the DOM, laid out in the pane at the stubbed scroll position (jsdom has no layout). */
function mockLayout(log: HTMLElement, state: { scrollTop: number; clientHeight: number }): void {
	vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
		let top = 0;
		let height = state.clientHeight;
		if (this !== log) {
			const rows = Array.from(log.querySelectorAll('[data-log-line]'));
			const row = this.closest('[data-log-line]');
			top = rows.indexOf(row as Element) * 20 - state.scrollTop;
			height = 20;
		}
		return { top, height, bottom: top + height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
	});
}

/** Like a browser: the content height follows the rows (20px each) and a scrollTop beyond the end reads back clamped. */
function stubDynamicScroll(el: HTMLElement, clientHeight: number): { raw: number } {
	const state = { raw: 0 };
	const height = (): number => el.querySelectorAll('[data-log-line]').length * 20;
	Object.defineProperty(el, 'scrollHeight', { configurable: true, get: height });
	Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => clientHeight });
	Object.defineProperty(el, 'scrollTop', {
		configurable: true,
		get: () => Math.max(0, Math.min(state.raw, height() - clientHeight)),
		set: (v: number) => {
			state.raw = v;
		},
	});
	return state;
}

const makeLines = (n: number, prefix = 'line'): string[] => Array.from({ length: n }, (_, i) => `${prefix} ${i + 1}`);

const getLog = (): HTMLElement => screen.getByRole('log');
const rowsText = (): string[] => Array.from(getLog().querySelectorAll('[data-log-line]')).map(r => r.textContent ?? '');
const followButton = (): HTMLElement => screen.getByRole('button', { name: 'Follow' });
const searchInput = (): HTMLElement => screen.getByRole('searchbox', { name: 'Search the log' });
const status = (): HTMLElement => screen.getByRole('status');
const activeMarks = (): Element[] => Array.from(getLog().querySelectorAll('mark[data-active="true"]'));

function type(value: string): void {
	fireEvent.change(searchInput(), { target: { value } });
}

function renderPane(props: Partial<LogPaneProps> = {}) {
	return render(<LogPane lines={makeLines(3)} {...props} />);
}

describe('LogPane: the region', () => {
	it('is a log region named "Log" by default, announced by nobody by default', () => {
		renderPane();
		const log = getLog();
		expect(log).toHaveAccessibleName('Log');
		// role="log" implies aria-live="polite": off has to be written, not left out.
		expect(log).toHaveAttribute('aria-live', 'off');
	});

	it('takes the accessible name from ariaLabel, and aria-live polite when asked', () => {
		renderPane({ ariaLabel: 'Build output', ariaLive: 'polite' });
		expect(screen.getByRole('log', { name: 'Build output' })).toHaveAttribute('aria-live', 'polite');
	});

	it('keeps the defaults, with one warning, for an odd ariaLabel or ariaLive', () => {
		const warn = spyWarn();
		const odd = { ariaLabel: 42, ariaLive: 'assertive' } as unknown as Partial<LogPaneProps>;
		const { rerender } = renderPane(odd);
		rerender(<LogPane lines={makeLines(3)} {...odd} />);
		expect(getLog()).toHaveAccessibleName('Log');
		expect(getLog()).toHaveAttribute('aria-live', 'off');
		const warnings = paneWarnings(warn);
		expect(warnings).toHaveLength(2);
		expect(warnings.some(w => w.includes('ariaLabel') && w.includes('number'))).toBe(true);
		expect(warnings.some(w => w.includes('ariaLive') && w.includes('string'))).toBe(true);
	});

	it('can be reached and scrolled with the keyboard', () => {
		renderPane();
		expect(getLog()).toHaveAttribute('tabindex', '0');
	});
});

describe('LogPane: lines', () => {
	it('shows strings and { id, text } objects, oldest first', () => {
		renderPane({ lines: ['first', { text: 'second' }, { id: 'c', text: 'third' }] });
		expect(rowsText()).toEqual(['first', 'second', 'third']);
	});

	it('says so when there is nothing to show', () => {
		renderPane({ lines: [] });
		expect(getLog()).toHaveTextContent('No lines.');
	});

	it('renders text as text, never as HTML', () => {
		const html = '<img src=x onerror=alert(1)><b>bold</b><script>1</script>';
		renderPane({ lines: [html] });
		expect(getLog().querySelector('img, b, script')).toBeNull();
		expect(rowsText()).toEqual([html]);
	});

	it('does not parse HTML in a matched line either', () => {
		renderPane({ lines: ['<b>bold</b> text'], search: true });
		type('bold');
		expect(getLog().querySelector('b')).toBeNull();
		expect(Array.from(getLog().querySelectorAll('mark')).map(m => m.textContent)).toEqual(['bold']);
		expect(rowsText()).toEqual(['<b>bold</b> text']);
	});

	it('strips escape sequences by default, and keeps them when stripAnsi is false', () => {
		const line = '\u001b[31mred\u001b[0m text';
		const { unmount } = renderPane({ lines: [line] });
		expect(rowsText()).toEqual(['red text']);
		unmount();
		renderPane({ lines: [line], stripAnsi: false });
		expect(rowsText()).toEqual([line]);
	});

	it('does not show the half of an escape sequence that was cut', () => {
		renderPane({ lines: ['before \u001b[3', 'before \u001b]0;title'] });
		expect(rowsText()).toEqual(['before ', 'before ']);
	});

	it('searches the text without its escape sequences', () => {
		renderPane({ lines: ['ER\u001b[31mROR here'], search: true });
		type('error');
		expect(status()).toHaveTextContent('1 of 1');
	});

	it('keeps the DOM of a line while older lines are trimmed away from the front, when it has an id', () => {
		const { rerender } = renderPane({ lines: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }] });
		const b = getLog().querySelectorAll('[data-log-line]')[1];
		rerender(<LogPane lines={[{ id: 'b', text: 'B' }, { id: 'c', text: 'C' }, { id: 'd', text: 'D' }]} />);
		expect(rowsText()).toEqual(['B', 'C', 'D']);
		expect(getLog().querySelectorAll('[data-log-line]')[0]).toBe(b);
		expect(b.isConnected).toBe(true);
	});

	it('warns once and falls back to the position when ids are repeated or not text', () => {
		const warn = spyWarn();
		const lines = [{ id: 'x', text: 'one' }, { id: 'x', text: 'two' }, { id: 7, text: 'three' }] as unknown as LogPaneProps['lines'];
		const { rerender } = renderPane({ lines });
		rerender(<LogPane lines={lines} />);
		expect(rowsText()).toEqual(['one', 'two', 'three']);
		const warnings = paneWarnings(warn);
		expect(warnings).toHaveLength(2);
		expect(warnings.some(w => w.includes('unique'))).toBe(true);
		expect(warnings.some(w => w.includes('id of a line must be a string'))).toBe(true);
	});

	describe('odd input', () => {
		it.each([
			['undefined', undefined],
			['null', null],
			['a string', 'a single line'],
			['an object', { text: 'x' }],
			['a number', 12],
		])('shows nothing and warns once when lines is %s', (_label, value) => {
			const warn = spyWarn();
			const { rerender } = renderPane({ lines: value as unknown as LogPaneProps['lines'] });
			rerender(<LogPane lines={value as unknown as LogPaneProps['lines']} />);
			expect(rowsText()).toEqual([]);
			expect(getLog()).toHaveTextContent('No lines.');
			const warnings = paneWarnings(warn);
			expect(warnings).toHaveLength(1);
			expect(warnings[0]).toContain('lines must be an array');
		});

		it('shows an empty line, and warns once, for a line that is not text', () => {
			const warn = spyWarn();
			const lines = ['ok', { text: 42 }, { text: null }, {}, null, 7, ['x']] as unknown as LogPaneProps['lines'];
			const { rerender } = renderPane({ lines });
			rerender(<LogPane lines={lines} />);
			expect(rowsText()).toEqual(['ok', '', '', '', '', '', '']);
			const warnings = paneWarnings(warn);
			expect(warnings).toHaveLength(1);
			expect(warnings[0]).toContain('string text');
		});

		it('does not warn for valid lines', () => {
			const warn = spyWarn();
			renderPane({ lines: ['a', { text: 'b' }, { id: 'c', text: '' }] });
			expect(paneWarnings(warn)).toEqual([]);
		});
	});
});

describe('LogPane: maxLines', () => {
	it('keeps the newest lines and says how many older ones are hidden', () => {
		renderPane({ lines: makeLines(10), maxLines: 3 });
		expect(rowsText()).toEqual(['line 8', 'line 9', 'line 10']);
		expect(screen.getByText('7 older lines hidden')).toBeInTheDocument();
	});

	it('uses the singular for one hidden line, and shows no notice when nothing is hidden', () => {
		const { rerender } = renderPane({ lines: makeLines(4), maxLines: 3 });
		expect(screen.getByText('1 older line hidden')).toBeInTheDocument();
		rerender(<LogPane lines={makeLines(3)} maxLines={3} />);
		expect(screen.queryByText(/older/)).toBeNull();
	});

	it('defaults to 5000: the 5001st line from the end is the first one hidden', () => {
		renderPane({ lines: makeLines(5001) });
		expect(rowsText()).toHaveLength(5000);
		expect(rowsText()[0]).toBe('line 2');
		expect(screen.getByText('1 older line hidden')).toBeInTheDocument();
	});

	it('shows everything with Infinity', () => {
		renderPane({ lines: makeLines(30), maxLines: Infinity });
		expect(rowsText()).toHaveLength(30);
		expect(screen.queryByText(/older/)).toBeNull();
	});

	it.each([['0', 0], ['a negative number', -5], ['a fraction', 2.5], ['NaN', NaN], ['text', '10'], ['null', null]])('uses 5000, with one warning, when maxLines is %s', (_label, value) => {
		const warn = spyWarn();
		const { rerender } = renderPane({ lines: makeLines(5), maxLines: value as unknown as number });
		rerender(<LogPane lines={makeLines(5)} maxLines={value as unknown as number} />);
		expect(rowsText()).toHaveLength(5);
		const warnings = paneWarnings(warn);
		expect(warnings).toHaveLength(1);
		expect(warnings[0]).toContain('maxLines');
	});

	it('gives the slots the position in lines, not in what is shown', () => {
		const seen: number[] = [];
		renderPane({
			lines: makeLines(5),
			maxLines: 2,
			renderLinePrefix: (_l, i) => {
				seen.push(i);
				return `#${i}`;
			},
		});
		expect(Array.from(new Set(seen))).toEqual([3, 4]);
		expect(rowsText()).toEqual(['#3line 4', '#4line 5']);
	});
});

describe('LogPane: follow toggle', () => {
	it('is a button that is pressed while following, reached by Tab and operated with Enter and Space', async () => {
		const user = userEvent.setup();
		renderPane();
		expect(followButton()).toHaveAttribute('aria-pressed', 'true');
		expect(followButton().tagName).toBe('BUTTON');
		await user.tab();
		expect(followButton()).toHaveFocus();
		await user.keyboard('{Enter}');
		expect(followButton()).toHaveAttribute('aria-pressed', 'false');
		await user.keyboard(' ');
		expect(followButton()).toHaveAttribute('aria-pressed', 'true');
	});

	it('starts paused with defaultFollow false', () => {
		renderPane({ defaultFollow: false });
		expect(followButton()).toHaveAttribute('aria-pressed', 'false');
	});

	it('toggles by itself when not controlled, and reports every change', () => {
		const onFollowChange = vi.fn();
		renderPane({ onFollowChange });
		fireEvent.click(followButton());
		expect(followButton()).toHaveAttribute('aria-pressed', 'false');
		expect(onFollowChange).toHaveBeenLastCalledWith(false);
		fireEvent.click(followButton());
		expect(followButton()).toHaveAttribute('aria-pressed', 'true');
		expect(onFollowChange).toHaveBeenLastCalledWith(true);
		expect(onFollowChange).toHaveBeenCalledTimes(2);
	});

	it('jumps to the bottom when turned back on', () => {
		renderPane({ defaultFollow: false });
		const state = stubScroll(getLog(), { scrollHeight: 900, clientHeight: 200, scrollTop: 100 });
		fireEvent.click(followButton());
		expect(state.scrollTop).toBe(900);
	});

	it('is controlled by follow: the pane only asks, the parent decides', () => {
		const onFollowChange = vi.fn();
		const { rerender } = renderPane({ follow: true, onFollowChange });
		fireEvent.click(followButton());
		expect(onFollowChange).toHaveBeenCalledWith(false);
		// The parent did not pass the new value back: nothing changed.
		expect(followButton()).toHaveAttribute('aria-pressed', 'true');
		rerender(<LogPane lines={makeLines(3)} follow={false} onFollowChange={onFollowChange} />);
		expect(followButton()).toHaveAttribute('aria-pressed', 'false');
	});

	it('does not call onFollowChange when the value does not change', () => {
		const onFollowChange = vi.fn();
		const { rerender } = renderPane({ follow: true, onFollowChange });
		rerender(<LogPane lines={makeLines(3)} follow={false} onFollowChange={onFollowChange} />);
		expect(onFollowChange).not.toHaveBeenCalled();
	});

	it('keeps its own state, with one warning, when follow is not a boolean', () => {
		const warn = spyWarn();
		renderPane({ follow: 'yes' as unknown as boolean });
		expect(followButton()).toHaveAttribute('aria-pressed', 'true');
		fireEvent.click(followButton());
		expect(followButton()).toHaveAttribute('aria-pressed', 'false');
		expect(paneWarnings(warn)).toHaveLength(1);
	});

	it('survives an onFollowChange that is not a function', () => {
		const warnless = vi.spyOn(console, 'error').mockImplementation(() => {});
		renderPane({ onFollowChange: 'x' as unknown as () => void });
		fireEvent.click(followButton());
		expect(followButton()).toHaveAttribute('aria-pressed', 'false');
		warnless.mockRestore();
	});
});

describe('LogPane: follow and scrolling (scroll metrics are stubbed, jsdom lays nothing out)', () => {
	it('stays at the bottom as lines are appended', () => {
		const { rerender } = renderPane({ lines: makeLines(3) });
		const state = stubScroll(getLog(), { scrollHeight: 1000, clientHeight: 200 });
		rerender(<LogPane lines={makeLines(4)} />);
		expect(state.scrollTop).toBe(1000);
		state.scrollHeight = 1200;
		rerender(<LogPane lines={makeLines(5)} />);
		expect(state.scrollTop).toBe(1200);
	});

	it('does not move the view when it is not following', () => {
		const { rerender } = renderPane({ lines: makeLines(3), defaultFollow: false });
		const state = stubScroll(getLog(), { scrollHeight: 1000, clientHeight: 200, scrollTop: 150 });
		rerender(<LogPane lines={makeLines(8)} defaultFollow={false} />);
		expect(state.scrollTop).toBe(150);
	});

	it('pauses, once, when the reader scrolls away from the bottom, and stays put when lines arrive', () => {
		const onFollowChange = vi.fn();
		const { rerender } = renderPane({ lines: makeLines(3), onFollowChange });
		const state = stubScroll(getLog(), { scrollHeight: 1000, clientHeight: 200 });
		state.scrollTop = 100;
		fireEvent.scroll(getLog());
		fireEvent.scroll(getLog());
		expect(followButton()).toHaveAttribute('aria-pressed', 'false');
		expect(onFollowChange).toHaveBeenCalledTimes(1);
		expect(onFollowChange).toHaveBeenCalledWith(false);
		state.scrollHeight = 1100;
		rerender(<LogPane lines={makeLines(6)} onFollowChange={onFollowChange} />);
		expect(state.scrollTop).toBe(100);
	});

	it('resumes when the reader scrolls back to the bottom: less than 20px away is the bottom, 20px is not', () => {
		const onFollowChange = vi.fn();
		const { rerender } = renderPane({ lines: makeLines(3), onFollowChange });
		const state = stubScroll(getLog(), { scrollHeight: 1000, clientHeight: 200 });
		state.scrollTop = 0;
		fireEvent.scroll(getLog());
		expect(followButton()).toHaveAttribute('aria-pressed', 'false');
		// 1000 - 200 - 20 = 780: exactly 20px from the bottom.
		state.scrollTop = 780;
		fireEvent.scroll(getLog());
		expect(followButton()).toHaveAttribute('aria-pressed', 'false');
		state.scrollTop = 781;
		fireEvent.scroll(getLog());
		expect(followButton()).toHaveAttribute('aria-pressed', 'true');
		expect(onFollowChange).toHaveBeenLastCalledWith(true);
		state.scrollHeight = 1300;
		rerender(<LogPane lines={makeLines(7)} onFollowChange={onFollowChange} />);
		expect(state.scrollTop).toBe(1300);
	});

	it('a controlled pane asks to pause on scroll, and does not pause by itself', () => {
		const onFollowChange = vi.fn();
		renderPane({ follow: true, onFollowChange });
		const state = stubScroll(getLog(), { scrollHeight: 1000, clientHeight: 200 });
		state.scrollTop = 0;
		fireEvent.scroll(getLog());
		expect(onFollowChange).toHaveBeenCalledWith(false);
		expect(followButton()).toHaveAttribute('aria-pressed', 'true');
	});

	it('reports a controlled pane request once per transition, not once per scroll event of a burst', () => {
		const onFollowChange = vi.fn();
		const { rerender } = renderPane({ follow: true, onFollowChange });
		const state = stubScroll(getLog(), { scrollHeight: 1000, clientHeight: 200 });
		for (const top of [500, 400, 300, 200]) {
			state.scrollTop = top;
			fireEvent.scroll(getLog());
		}
		expect(onFollowChange.mock.calls).toEqual([[false]]);
		// The parent accepts, then turns it back on by itself: a new move away is a new transition.
		rerender(<LogPane lines={makeLines(3)} follow={false} onFollowChange={onFollowChange} />);
		rerender(<LogPane lines={makeLines(3)} follow onFollowChange={onFollowChange} />);
		state.scrollTop = 0;
		fireEvent.scroll(getLog());
		fireEvent.scroll(getLog());
		expect(onFollowChange.mock.calls).toEqual([[false], [false]]);
	});

	it('reports every press of the toggle, even when a controlling parent ignores them', () => {
		const onFollowChange = vi.fn();
		renderPane({ follow: true, onFollowChange });
		fireEvent.click(followButton());
		fireEvent.click(followButton());
		expect(onFollowChange.mock.calls).toEqual([[false], [false]]);
	});

	it('puts the view at the bottom in the layout phase, before the next effects and the paint', () => {
		const seen: number[] = [];
		let state: ScrollState | null = null;
		// A sibling after the pane: its layout effect runs after the pane layout effect and before any passive effect.
		function Probe({ lines }: { lines: number }) {
			React.useLayoutEffect(() => {
				if (state !== null) {
					seen.push(state.scrollTop);
				}
			}, [lines]);
			return null;
		}
		const { rerender } = render(
			<>
				<LogPane lines={makeLines(3)} />
				<Probe lines={3} />
			</>,
		);
		state = stubScroll(getLog(), { scrollHeight: 1000, clientHeight: 200 });
		rerender(
			<>
				<LogPane lines={makeLines(4)} />
				<Probe lines={4} />
			</>,
		);
		expect(seen).toEqual([1000]);
	});

	describe('scrolls the pane makes itself', () => {
		it('are not taken for the reader: the event of a jump to the last match does not turn follow back on', () => {
			const onFollowChange = vi.fn();
			renderPane({ lines: makeLines(30), search: true, onFollowChange });
			const log = getLog();
			const state = stubScroll(log, { scrollHeight: 600, clientHeight: 200 });
			mockLayout(log, state);
			type('line');
			expect(followButton()).toHaveAttribute('aria-pressed', 'false');
			// Shift+Enter wraps to the last match, which is at the very bottom: the pane scrolls there itself.
			fireEvent.keyDown(searchInput(), { key: 'Enter', shiftKey: true });
			expect(state.scrollTop).toBe(400);
			// The browser reports that scroll with an event, later.
			fireEvent.scroll(log);
			expect(followButton()).toHaveAttribute('aria-pressed', 'false');
			expect(onFollowChange.mock.calls).toEqual([[false]]);
			// Only that one event is ignored: the reader moving is still heard, and so is the reader coming back to the bottom.
			state.scrollTop = 100;
			fireEvent.scroll(log);
			state.scrollTop = 400;
			fireEvent.scroll(log);
			expect(followButton()).toHaveAttribute('aria-pressed', 'true');
		});

		it('are not taken for the reader when the browser clamps the position because the content got shorter', () => {
			const onFollowChange = vi.fn();
			const { rerender } = renderPane({ lines: makeLines(30), defaultFollow: false, onFollowChange });
			const log = getLog();
			const raw = stubDynamicScroll(log, 200);
			raw.raw = 100;
			fireEvent.scroll(log);
			// 12 rows are 240px: the position 400 reads back as 40, which is the bottom.
			rerender(<LogPane lines={makeLines(12)} defaultFollow={false} onFollowChange={onFollowChange} />);
			expect(log.scrollTop).toBe(40);
			fireEvent.scroll(log);
			expect(followButton()).toHaveAttribute('aria-pressed', 'false');
			expect(onFollowChange).not.toHaveBeenCalled();
		});
	});

	describe('with lines appended on a timer', () => {
		beforeEach(() => {
			vi.useFakeTimers();
		});

		// Nothing else in this repository puts the real timers back: user-event, used further down, would wait for a clock that never ticks.
		afterEach(() => {
			vi.useRealTimers();
		});

		function Stream({ onFollowChange }: { onFollowChange?: (f: boolean) => void }) {
			const [lines, setLines] = useState<string[]>(makeLines(2));
			useEffect(() => {
				const id = setInterval(() => setLines(prev => [...prev, `line ${prev.length + 1}`]), 100);
				return () => clearInterval(id);
			}, []);
			return <LogPane lines={lines} onFollowChange={onFollowChange} />;
		}

		it('follows the stream, stops following when the reader scrolls up, and follows again when the toggle is pressed', () => {
			render(<Stream />);
			const log = getLog();
			// 20px per line: the height the browser would report.
			const state = stubScroll(log, { scrollHeight: 0, clientHeight: 40 });
			Object.defineProperty(log, 'scrollHeight', { configurable: true, get: () => log.querySelectorAll('[data-log-line]').length * 20 });
			act(() => {
				vi.advanceTimersByTime(300);
			});
			expect(rowsText()).toHaveLength(5);
			expect(state.scrollTop).toBe(100);

			state.scrollTop = 0;
			fireEvent.scroll(log);
			act(() => {
				vi.advanceTimersByTime(300);
			});
			expect(rowsText()).toHaveLength(8);
			expect(state.scrollTop).toBe(0);

			fireEvent.click(followButton());
			expect(state.scrollTop).toBe(160);
			act(() => {
				vi.advanceTimersByTime(100);
			});
			expect(state.scrollTop).toBe(180);
		});
	});
});

describe('LogPane: search', () => {
	const sample = ['Error: disk full', 'all fine', 'warning: ERROR code 2', 'error error'];

	it('has no search box unless search is on, and the pane stays a plain log', () => {
		renderPane({ lines: sample });
		expect(screen.queryByRole('searchbox')).toBeNull();
		expect(screen.queryByRole('status')).toBeNull();
		expect(getLog().querySelectorAll('mark')).toHaveLength(0);
	});

	it('counts the matches, case-insensitive, several per line, and marks them', () => {
		renderPane({ lines: sample, search: true });
		type('error');
		expect(status()).toHaveTextContent('1 of 4');
		expect(Array.from(getLog().querySelectorAll('mark')).map(m => m.textContent)).toEqual(['Error', 'ERROR', 'error', 'error']);
		// Highlight only: every line is still there.
		expect(rowsText()).toEqual(sample);
	});

	it('says "no matches" and disables previous and next', () => {
		renderPane({ lines: sample, search: true });
		type('absent');
		expect(status()).toHaveTextContent('no matches');
		expect(screen.getByRole('button', { name: 'Next match' })).toBeDisabled();
		expect(screen.getByRole('button', { name: 'Previous match' })).toBeDisabled();
		expect(getLog().querySelectorAll('mark')).toHaveLength(0);
	});

	it('shows no count and no mark for an empty query', () => {
		renderPane({ lines: sample, search: true });
		type('error');
		type('');
		expect(status()).toHaveTextContent(/^$/);
		expect(getLog().querySelectorAll('mark')).toHaveLength(0);
	});

	it('goes to the next match with Enter and the previous one with Shift+Enter, wrapping around', () => {
		renderPane({ lines: sample, search: true });
		type('error');
		const input = searchInput();
		fireEvent.keyDown(input, { key: 'Enter' });
		expect(status()).toHaveTextContent('2 of 4');
		fireEvent.keyDown(input, { key: 'Enter' });
		fireEvent.keyDown(input, { key: 'Enter' });
		expect(status()).toHaveTextContent('4 of 4');
		fireEvent.keyDown(input, { key: 'Enter' });
		expect(status()).toHaveTextContent('1 of 4');
		fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
		expect(status()).toHaveTextContent('4 of 4');
		fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
		expect(status()).toHaveTextContent('3 of 4');
	});

	it('marks the active match, and only that one, as active', () => {
		renderPane({ lines: sample, search: true });
		type('error');
		const marks = Array.from(getLog().querySelectorAll('mark'));
		expect(activeMarks()).toEqual([marks[0]]);
		fireEvent.keyDown(searchInput(), { key: 'Enter' });
		expect(activeMarks()).toEqual([marks[1]]);
	});

	it('has next and previous buttons that do the same', () => {
		renderPane({ lines: sample, search: true });
		type('error');
		fireEvent.click(screen.getByRole('button', { name: 'Next match' }));
		expect(status()).toHaveTextContent('2 of 4');
		fireEvent.click(screen.getByRole('button', { name: 'Previous match' }));
		fireEvent.click(screen.getByRole('button', { name: 'Previous match' }));
		expect(status()).toHaveTextContent('4 of 4');
	});

	it('does not move on Enter when there is nothing to go to', () => {
		renderPane({ lines: sample, search: true });
		type('absent');
		expect(() => fireEvent.keyDown(searchInput(), { key: 'Enter' })).not.toThrow();
		expect(status()).toHaveTextContent('no matches');
	});

	it('treats regular expression characters as text', () => {
		renderPane({ lines: ['a.b(c', 'axb(c', 'x[1] *y* $z^', 'back\\slash'], search: true });
		type('a.b(');
		expect(status()).toHaveTextContent('1 of 1');
		expect(Array.from(getLog().querySelectorAll('mark')).map(m => m.textContent)).toEqual(['a.b(']);
		for (const [query, expected] of [['[1]', '1 of 1'], ['*y*', '1 of 1'], ['$z^', '1 of 1'], ['\\', '1 of 1'], ['(', '1 of 2'], ['[', '1 of 1'], ['.*', 'no matches'], ['?', 'no matches']] as const) {
			expect(() => type(query)).not.toThrow();
			expect(status()).toHaveTextContent(expected);
		}
	});

	it('counts what it holds and says so when older lines are hidden', () => {
		renderPane({ lines: ['old match', 'new match', 'other'], maxLines: 2, search: true });
		type('match');
		expect(status()).toHaveTextContent('1 of 1 (shown lines only)');
	});

	it('updates the count when matching lines are appended, and keeps the active match', () => {
		const { rerender } = renderPane({ lines: ['x', 'x'], search: true });
		type('x');
		fireEvent.keyDown(searchInput(), { key: 'Enter' });
		expect(status()).toHaveTextContent('2 of 2');
		rerender(<LogPane lines={['x', 'x', 'x', 'y']} search />);
		expect(status()).toHaveTextContent('2 of 3');
	});

	it('stays on the last match when the matches shrink below the active one', () => {
		const { rerender } = renderPane({ lines: ['x', 'x', 'x'], search: true });
		type('x');
		fireEvent.keyDown(searchInput(), { key: 'Enter' });
		fireEvent.keyDown(searchInput(), { key: 'Enter' });
		expect(status()).toHaveTextContent('3 of 3');
		rerender(<LogPane lines={['x']} search />);
		expect(status()).toHaveTextContent('1 of 1');
	});

	it('starts again at the first match when the query changes', () => {
		renderPane({ lines: sample, search: true });
		type('error');
		fireEvent.keyDown(searchInput(), { key: 'Enter' });
		type('errors');
		type('error');
		expect(status()).toHaveTextContent('1 of 4');
	});

	describe('filter mode', () => {
		it('shows only the lines with a match, and all of them again when the query is cleared', () => {
			renderPane({ lines: sample, search: true, searchMode: 'filter' });
			expect(rowsText()).toEqual(sample);
			type('error');
			expect(rowsText()).toEqual(['Error: disk full', 'warning: ERROR code 2', 'error error']);
			expect(status()).toHaveTextContent('1 of 4');
			type('');
			expect(rowsText()).toEqual(sample);
		});

		it('says that no line matches', () => {
			renderPane({ lines: sample, search: true, searchMode: 'filter' });
			type('absent');
			expect(rowsText()).toEqual([]);
			expect(getLog()).toHaveTextContent('No matching lines.');
		});

		it('filters nothing without search, and nothing in the default mode', () => {
			const { unmount } = renderPane({ lines: sample, searchMode: 'filter' });
			expect(rowsText()).toEqual(sample);
			unmount();
			renderPane({ lines: sample, search: true });
			type('absent');
			expect(rowsText()).toEqual(sample);
		});

		it('uses highlight, with one warning, for an unknown searchMode', () => {
			const warn = spyWarn();
			renderPane({ lines: sample, search: true, searchMode: 'hide' as unknown as 'filter' });
			type('absent');
			expect(rowsText()).toEqual(sample);
			expect(paneWarnings(warn)).toHaveLength(1);
		});
	});

	describe('going to a match', () => {
		function mountStubbed(props: Partial<LogPaneProps>) {
			const utils = renderPane(props);
			const log = getLog();
			const state = stubScroll(log, { scrollHeight: 600, clientHeight: 200 });
			mockLayout(log, state);
			return { ...utils, state };
		}

		it('moves the scroll position of the pane itself (never scrollIntoView, which would move the host page too), and stops following', () => {
			const scrollIntoView = vi.fn();
			Element.prototype.scrollIntoView = scrollIntoView;
			const onFollowChange = vi.fn();
			const { state } = mountStubbed({ lines: makeLines(30), search: true, onFollowChange });
			// "line 2", then "line 20" to "line 29": 11 matches, the first one in view already.
			type('line 2');
			expect(state.scrollTop).toBe(0);
			fireEvent.keyDown(searchInput(), { key: 'Enter' });
			// "line 20" is the 20th row: 380 to 400, below the 200px that are shown: its bottom edge goes to the bottom of the pane.
			expect(state.scrollTop).toBe(200);
			fireEvent.keyDown(searchInput(), { key: 'Enter', shiftKey: true });
			// Back to "line 2", the 2nd row (20 to 40): above the view, its top edge goes to the top of the pane.
			expect(state.scrollTop).toBe(20);
			expect(scrollIntoView).not.toHaveBeenCalled();
			expect(followButton()).toHaveAttribute('aria-pressed', 'false');
			expect(onFollowChange.mock.calls).toEqual([[false]]);
		});

		it('does not move a match that is in view', () => {
			const { state } = mountStubbed({ lines: makeLines(30), search: true });
			state.scrollTop = 100;
			type('line 7');
			// "line 7" is the 7th row, 120 to 140: in view (100 to 300).
			expect(state.scrollTop).toBe(100);
		});

		it('does not scroll or pause when lines are appended while a query is active', () => {
			const { rerender } = mountStubbed({ lines: ['x'], search: true, defaultFollow: false });
			type('x');
			fireEvent.click(followButton());
			rerender(<LogPane lines={['x', 'x']} search />);
			expect(followButton()).toHaveAttribute('aria-pressed', 'true');
		});

		it('does not pause following when there is no match to go to', () => {
			renderPane({ lines: sample, search: true });
			type('absent');
			expect(followButton()).toHaveAttribute('aria-pressed', 'true');
		});
	});

	describe('active match', () => {
		it('is told apart by more than colour: aria-current, and an underline that the other matches do not have', () => {
			renderPane({ lines: sample, search: true });
			type('error');
			const marks = Array.from(getLog().querySelectorAll('mark'));
			expect(marks[0]).toHaveAttribute('aria-current', 'true');
			expect(marks[0].className).toContain('underline');
			for (const other of marks.slice(1)) {
				expect(other).not.toHaveAttribute('aria-current');
				expect(other.className).not.toContain('underline');
			}
			fireEvent.keyDown(searchInput(), { key: 'Enter' });
			const after = Array.from(getLog().querySelectorAll('mark'));
			expect(after[0]).not.toHaveAttribute('aria-current');
			expect(after[1]).toHaveAttribute('aria-current', 'true');
		});
	});

	describe('Enter in the search box', () => {
		it('never submits a form around the pane', async () => {
			const user = userEvent.setup();
			const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
			render(
				<form onSubmit={onSubmit}>
					<LogPane lines={['alpha', 'beta']} search />
				</form>,
			);
			await user.type(searchInput(), 'zzz{Enter}');
			expect(status()).toHaveTextContent('no matches');
			await user.clear(searchInput());
			await user.type(searchInput(), '{Enter}');
			expect(onSubmit).not.toHaveBeenCalled();
		});

		it('does not run its default when there is no match, nor while an input method is composing', () => {
			renderPane({ lines: ['alpha', 'alpha'], search: true });
			type('zzz');
			expect(fireEvent.keyDown(searchInput(), { key: 'Enter' })).toBe(false);
			type('alpha');
			expect(fireEvent.keyDown(searchInput(), { key: 'Enter', isComposing: true })).toBe(false);
			// Composing: no navigation.
			expect(status()).toHaveTextContent('1 of 2');
			expect(fireEvent.keyDown(searchInput(), { key: 'Enter' })).toBe(false);
			expect(status()).toHaveTextContent('2 of 2');
		});
	});

	describe('a query with very many matches', () => {
		const many = Array.from({ length: 1200 }, () => 'e e');

		it('keeps the count exact and marks at most 500 matches, around the active one, and says so', () => {
			renderPane({ lines: many, search: true });
			type('e');
			expect(status()).toHaveTextContent('1 of 2400 (500 highlighted)');
			expect(getLog().querySelectorAll('mark')).toHaveLength(500);
			expect(activeMarks()).toHaveLength(1);
			// Wraps to the last match: the marks move to its neighbourhood, the active one is still marked.
			fireEvent.keyDown(searchInput(), { key: 'Enter', shiftKey: true });
			expect(status()).toHaveTextContent('2400 of 2400 (500 highlighted)');
			expect(getLog().querySelectorAll('mark')).toHaveLength(500);
			expect(activeMarks()).toHaveLength(1);
			// The first lines have no mark any more.
			expect(getLog().querySelector('[data-log-line]')?.querySelector('mark')).toBeNull();
		});

		it('says nothing about highlighting when every match is marked', () => {
			renderPane({ lines: many.slice(0, 100), search: true });
			type('e');
			expect(status()).toHaveTextContent(/^1 of 200$/);
			expect(getLog().querySelectorAll('mark')).toHaveLength(200);
		});
	});
});

describe('LogPane: scrollToLine', () => {
	const many = makeLines(50);

	/** Mounted with nothing to scroll to, then given the target: the stubs cannot exist before the first render. */
	function mountStubbed(lines: LogPaneProps['lines'], props: Partial<LogPaneProps> = {}) {
		const utils = renderPane({ lines, ...props });
		const log = getLog();
		const state = stubScroll(log, { scrollHeight: 2000, clientHeight: 200 });
		mockLayout(log, state);
		const scrollTo = (target: LogPaneProps['scrollToLine'], next: LogPaneProps['lines'] = lines) =>
			utils.rerender(<LogPane lines={next} scrollToLine={target} {...props} />);
		return { ...utils, state, scrollTo };
	}

	it('centres a line given by position in the pane, with no scrollIntoView, and stops following', () => {
		const scrollIntoView = vi.fn();
		Element.prototype.scrollIntoView = scrollIntoView;
		const onFollowChange = vi.fn();
		const { state, scrollTo } = mountStubbed(many, { onFollowChange });
		scrollTo(30);
		// Row 30 is at 600 to 620 in a pane of 200: centred, its top edge goes to 600 - 90.
		expect(state.scrollTop).toBe(510);
		expect(scrollIntoView).not.toHaveBeenCalled();
		expect(followButton()).toHaveAttribute('aria-pressed', 'false');
		expect(onFollowChange.mock.calls).toEqual([[false]]);
	});

	it('goes to a line given by id', () => {
		const lines = Array.from({ length: 30 }, (_, i) => ({ id: 'id' + i, text: 'T' + i }));
		const { state, scrollTo } = mountStubbed(lines);
		scrollTo('id20');
		expect(state.scrollTop).toBe(310);
	});

	it('does nothing for a line that is not there, then goes to it when it arrives', () => {
		const { state, scrollTo } = mountStubbed(makeLines(3), { defaultFollow: false });
		scrollTo(25);
		expect(state.scrollTop).toBe(0);
		expect(followButton()).toHaveAttribute('aria-pressed', 'false');
		scrollTo(25, makeLines(40));
		expect(state.scrollTop).toBe(410);
	});

	it('does nothing for a line hidden by maxLines', () => {
		const onFollowChange = vi.fn();
		const { state, scrollTo } = mountStubbed(many, { defaultFollow: false, maxLines: 3, onFollowChange });
		scrollTo(0);
		expect(state.scrollTop).toBe(0);
		expect(onFollowChange).not.toHaveBeenCalled();
	});

	it('waits for a line that the search filter hides, and goes to it when the filter lets it appear', () => {
		const lines = makeLines(40);
		const { state, scrollTo } = mountStubbed(lines, { search: true, searchMode: 'filter' });
		type('line 1');
		state.scrollTop = 0;
		// Row 30 is "line 31": not a match of "line 1", so it is not shown.
		scrollTo(30);
		expect(state.scrollTop).toBe(0);
		type('');
		expect(state.scrollTop).toBe(510);
	});

	it('goes to the line once per value: the same value again does nothing, undefined then the value goes again', () => {
		const { state, scrollTo } = mountStubbed(many);
		scrollTo(30);
		expect(state.scrollTop).toBe(510);
		state.scrollTop = 0;
		scrollTo(30);
		expect(state.scrollTop).toBe(0);
		scrollTo(undefined);
		expect(state.scrollTop).toBe(0);
		scrollTo(30);
		expect(state.scrollTop).toBe(510);
		scrollTo(20);
		expect(state.scrollTop).toBe(310);
	});

	it('does not go back to a line it already went to when a filter hides it and shows it again', () => {
		const { state, scrollTo } = mountStubbed(makeLines(40), { search: true, searchMode: 'filter' });
		scrollTo(30);
		expect(state.scrollTop).toBe(510);
		type('line 1');
		state.scrollTop = 50;
		type('');
		expect(state.scrollTop).toBe(50);
	});

	it('asks to stop following, and a controlling parent that does not follow the request keeps it on', () => {
		const onFollowChange = vi.fn();
		const { scrollTo } = mountStubbed(many, { follow: true, onFollowChange });
		scrollTo(5);
		expect(onFollowChange).toHaveBeenCalledWith(false);
		expect(followButton()).toHaveAttribute('aria-pressed', 'true');
	});

	it('warns once and ignores a value that is neither a position nor an id', () => {
		const warn = spyWarn();
		const { rerender } = renderPane({ lines: makeLines(3), scrollToLine: {} as unknown as number });
		rerender(<LogPane lines={makeLines(3)} scrollToLine={{} as unknown as number} />);
		expect(paneWarnings(warn)).toHaveLength(1);
		expect(paneWarnings(warn)[0]).toContain('scrollToLine');
		expect(followButton()).toHaveAttribute('aria-pressed', 'true');
	});
});

describe('LogPane: size', () => {
	const rootOf = (container: HTMLElement): HTMLElement => container.firstElementChild as HTMLElement;

	it('is as tall as its lines, up to 75vh, by default', () => {
		const { container } = renderPane();
		expect(rootOf(container).getAttribute('style')).toBeNull();
		expect(rootOf(container).className).toContain('max-h-[75vh]');
	});

	it('fills the viewport minus the offset it is given, no pixel constant of its own', () => {
		const { container } = renderPane({ fillHeight: true, fillOffset: '7.75rem' });
		expect(rootOf(container).style.height).toBe('calc(100vh - 7.75rem)');
		expect(rootOf(container).className).not.toContain('max-h-');
	});

	it('takes a number of pixels as the offset, and 0 when none is given', () => {
		const { container, rerender } = renderPane({ fillHeight: true, fillOffset: 124 });
		expect(rootOf(container).style.height).toBe('calc(100vh - 124px)');
		rerender(<LogPane lines={makeLines(3)} fillHeight />);
		expect(rootOf(container).style.height).toBe('calc(100vh - 0px)');
	});

	it('has a fixed height, as pixels or as a CSS length', () => {
		const { container, rerender } = renderPane({ height: 320 });
		expect(rootOf(container).style.height).toBe('320px');
		rerender(<LogPane lines={makeLines(3)} height="20rem" />);
		expect(rootOf(container).style.height).toBe('20rem');
		expect(rootOf(container).className).not.toContain('max-h-');
	});

	it('lets height win over fillHeight, with one warning', () => {
		const warn = spyWarn();
		const { container } = renderPane({ height: 200, fillHeight: true, fillOffset: 50 });
		expect(rootOf(container).style.height).toBe('200px');
		expect(paneWarnings(warn)).toEqual(['LogPane: height and fillHeight are both set; height wins.']);
	});

	it.each([['text that is not a length', 'tall'], ['a negative number', -10], ['NaN', NaN], ['an injection attempt', '10px); background: url(x']])('ignores a height that is %s, with one warning', (_label, value) => {
		const warn = spyWarn();
		const { container, rerender } = renderPane({ height: value as unknown as number });
		rerender(<LogPane lines={makeLines(3)} height={value as unknown as number} />);
		expect(rootOf(container).getAttribute('style')).toBeNull();
		expect(rootOf(container).className).toContain('max-h-[75vh]');
		expect(paneWarnings(warn)).toHaveLength(1);
		expect(paneWarnings(warn)[0]).toContain('height');
	});

	it('uses 0 for a fillOffset that is odd, and says that fillOffset alone does nothing', () => {
		const warn = spyWarn();
		const { container, unmount } = renderPane({ fillHeight: true, fillOffset: 'a lot' });
		expect(rootOf(container).style.height).toBe('calc(100vh - 0px)');
		unmount();
		const second = renderPane({ fillOffset: 40 });
		expect(rootOf(second.container).getAttribute('style')).toBeNull();
		const warnings = paneWarnings(warn);
		expect(warnings).toHaveLength(2);
		expect(warnings[1]).toContain('without fillHeight');
	});
});

describe('LogPane: slots', () => {
	it('shows the prefix before the text, and does not search it', () => {
		renderPane({ lines: ['hello'], search: true, renderLinePrefix: (_l, i) => `[${i}]` });
		expect(rowsText()).toEqual(['[0]hello']);
		type('[0]');
		expect(status()).toHaveTextContent('no matches');
		type('hello');
		expect(status()).toHaveTextContent('1 of 1');
	});

	it('gives the slot the line, with its id and the text as given', () => {
		const prefix = vi.fn(() => null);
		renderPane({ lines: ['plain', { id: 'k', text: '\u001b[1mbold\u001b[0m' }], renderLinePrefix: prefix });
		expect(prefix).toHaveBeenCalledWith({ text: 'plain' }, 0);
		expect(prefix).toHaveBeenCalledWith({ id: 'k', text: '\u001b[1mbold\u001b[0m' }, 1);
	});

	it('shows no prefix cell when the slot returns nothing', () => {
		renderPane({ lines: ['a'], renderLinePrefix: () => null });
		expect(getLog().querySelectorAll('[data-log-line] span')).toHaveLength(1);
	});

	it('has an expand button only for the lines that have a detail, and expands and collapses it', () => {
		renderPane({ lines: ['a', 'b', 'c'], renderLineDetail: (l, i) => (l.text === 'b' ? <p>detail of {i}</p> : undefined) });
		const buttons = screen.getAllByRole('button', { name: 'Show details' });
		expect(buttons).toHaveLength(1);
		expect(within(getLog().querySelectorAll('[data-log-line]')[1] as HTMLElement).getByRole('button', { name: 'Show details' })).toBe(buttons[0]);
		expect(buttons[0]).toHaveAttribute('aria-expanded', 'false');
		expect(screen.queryByText('detail of 1')).toBeNull();

		fireEvent.click(buttons[0]);
		const hide = screen.getByRole('button', { name: 'Hide details' });
		expect(hide).toHaveAttribute('aria-expanded', 'true');
		expect(screen.getByText('detail of 1')).toBeInTheDocument();
		expect(hide.getAttribute('aria-controls')).toBe(screen.getByText('detail of 1').parentElement?.id);

		fireEvent.click(hide);
		expect(screen.queryByText('detail of 1')).toBeNull();
		expect(screen.getByRole('button', { name: 'Show details' })).toHaveAttribute('aria-expanded', 'false');
	});

	it('treats null, undefined, false and an empty string as no detail', () => {
		renderPane({ lines: ['a', 'b', 'c', 'd', 'e'], renderLineDetail: (_l, i) => [null, undefined, false, '', 'yes'][i] });
		expect(screen.getAllByRole('button', { name: 'Show details' })).toHaveLength(1);
	});

	it('keeps a detail open when lines are appended', () => {
		const detail = () => <span>more</span>;
		const { rerender } = renderPane({ lines: [{ id: 'a', text: 'A' }], renderLineDetail: detail });
		fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
		rerender(<LogPane lines={[{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }]} renderLineDetail={detail} />);
		expect(screen.getByText('more')).toBeInTheDocument();
		expect(screen.getAllByRole('button', { name: 'Hide details' })).toHaveLength(1);
	});

	it('shows the line, and warns once, when a slot throws', () => {
		const warn = spyWarn();
		const boom = () => {
			throw new Error('boom');
		};
		const { rerender } = renderPane({ lines: ['a', 'b'], renderLinePrefix: boom, renderLineDetail: boom });
		rerender(<LogPane lines={['a', 'b']} renderLinePrefix={boom} renderLineDetail={boom} />);
		expect(rowsText()).toEqual(['a', 'b']);
		expect(screen.queryByRole('button', { name: 'Show details' })).toBeNull();
		const warnings = paneWarnings(warn);
		expect(warnings).toHaveLength(2);
		expect(warnings.every(w => w.includes('boom'))).toBe(true);
	});

	it('ignores a slot that is not a function, with one warning', () => {
		const warn = spyWarn();
		renderPane({ lines: ['a'], renderLinePrefix: 'x' as unknown as () => null, renderLineDetail: {} as unknown as () => null });
		expect(rowsText()).toEqual(['a']);
		expect(paneWarnings(warn)).toHaveLength(2);
	});
});

describe('LogPane: keyboard', () => {
	it('reaches every control with Tab, in reading order, down to the expand buttons', async () => {
		const user = userEvent.setup();
		renderPane({ lines: ['x', 'x'], search: true, renderLineDetail: () => 'detail' });
		type('x');
		const order: Array<[string, string]> = [
			['searchbox', 'Search the log'],
			['button', 'Clear search'],
			['button', 'Previous match'],
			['button', 'Next match'],
			['button', 'Follow'],
			['log', 'Log'],
		];
		for (const [role, name] of order) {
			await user.tab();
			expect(screen.getByRole(role, { name })).toHaveFocus();
		}
		await user.tab();
		expect(screen.getAllByRole('button', { name: 'Show details' })[0]).toHaveFocus();
		await user.keyboard('{Enter}');
		expect(screen.getByRole('button', { name: 'Hide details' })).toHaveFocus();
	});

	it('makes the log region a tab stop, so the keyboard can scroll it', async () => {
		const user = userEvent.setup();
		renderPane();
		await user.tab();
		await user.tab();
		expect(getLog()).toHaveFocus();
	});

	it('searches and moves between matches with the keyboard alone', async () => {
		const user = userEvent.setup();
		renderPane({ lines: ['x', 'x', 'x'], search: true });
		await user.tab();
		await user.keyboard('x');
		expect(status()).toHaveTextContent('1 of 3');
		await user.keyboard('{Enter}{Enter}');
		expect(status()).toHaveTextContent('3 of 3');
		await user.keyboard('{Shift>}{Enter}{/Shift}');
		expect(status()).toHaveTextContent('2 of 3');
	});

	it('keeps a key other than Enter in the search box for typing', () => {
		renderPane({ lines: ['x', 'x'], search: true });
		type('x');
		const notPrevented = fireEvent.keyDown(searchInput(), { key: 'a' });
		expect(notPrevented).toBe(true);
		expect(status()).toHaveTextContent('1 of 2');
	});
});

describe('LogPane: cost', () => {
	it('does not strip the same text again when the array of lines is replaced by one that holds the same lines', () => {
		const calls: string[] = [];
		const original = stripAnsiModule.stripAnsi;
		const spy = vi.spyOn(stripAnsiModule, 'stripAnsi').mockImplementation(t => {
			calls.push(t);
			return original(t);
		});
		const a = '\u001b[31mfirst\u001b[0m';
		const b = '\u001b[32msecond\u001b[0m';
		const { rerender } = renderPane({ lines: [a, b] });
		expect(calls).toEqual([a, b]);
		rerender(<LogPane lines={[a, b, '\u001b[33mthird\u001b[0m']} />);
		expect(calls).toHaveLength(3);
		expect(rowsText()).toEqual(['first', 'second', 'third']);
		spy.mockRestore();
	});

	it('gives the expand buttons no tooltip card of their own (one per line would be thousands of them), and keeps their name', () => {
		renderPane({ lines: makeLines(40), renderLineDetail: () => 'detail' });
		const buttons = screen.getAllByRole('button', { name: 'Show details' });
		expect(buttons).toHaveLength(40);
		// With a tooltip the button sits in a wrapper span; without one it is a direct child of the line row.
		expect(buttons[0].parentElement?.tagName).toBe('DIV');
		expect(getLog().querySelector('[role="tooltip"]')).toBeNull();
	});
});
