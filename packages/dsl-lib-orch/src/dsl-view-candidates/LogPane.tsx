import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ChevronDown, ChevronRight, ChevronUp } from 'lucide-react';
import { ChipButton } from '../controls/ChipButton.js';
import { IconButton } from '../controls/IconButton.js';
import { SearchBar } from '../table/SearchBar.js';
import { reportAuthoringMistake } from '@dsl-ui/utils/devDiagnostics.js';
import { stripAnsi } from '@dsl-ui/utils/stripAnsi.js';

/** A line of the pane. A plain string is the same as `{ text }`. */
export interface LogPaneLine {
	/** Optional stable identity, unique in the list: the key of the line, and what `scrollToLine` can name. Without it the position in `lines` is the key. */
	id?: string;
	text: string;
}

export interface LogPaneProps {
	/**
	 * The lines to show, oldest first: strings, or `{ id?, text }`. The pane never assumes it holds every line of the source: it shows
	 * (and searches, and counts) only the newest `maxLines` of what it is given. Not an array: one dev warning, nothing is shown.
	 */
	lines: ReadonlyArray<string | LogPaneLine>;
	/** The accessible name of the log region. Default "Log". */
	ariaLabel?: string;
	/**
	 * Whether a screen reader announces appended lines. Default 'off': a busy stream would drown the reader. With 'polite' the reader may also
	 * hear changes that are not new lines: the highlight marks appearing while a search is typed, and a detail opening or closing.
	 */
	ariaLive?: 'off' | 'polite';
	/** Follow is on: the pane stays at the bottom as lines are appended. Giving it makes the follow state controlled (see `onFollowChange`). */
	follow?: boolean;
	/** The follow state at mount when `follow` is not given. Default true. */
	defaultFollow?: boolean;
	/**
	 * Called with the new state when follow changes: the toggle, the reader scrolling away from the bottom (off) or back to it (on),
	 * a search navigation or a `scrollToLine` (off). A controlled pane changes only if the parent passes the new value back.
	 */
	onFollowChange?: (follow: boolean) => void;
	/** Shows the follow chip in the toolbar. Default true. With false the chip is gone (and the toolbar with it when the search box is not there either): the caller drives follow with `follow` and `onFollowChange`, from its own control. */
	showFollowToggle?: boolean;
	/**
	 * true: the pane draws the search box (match count, previous/next, Enter / Shift+Enter). Default false.
	 * 'external': the pane draws no search UI at all, the caller owns the input, the buttons and the "3 of 12" text (it knows `activeMatch`
	 * and the total): it gives the text in `query`, learns the number of matches from `onMatchCountChange`, and moves between matches with
	 * `activeMatch`. The pane marks (or filters by) the matches exactly like the search box does, scrolls to the active one (never
	 * `scrollIntoView`) and stops following, like Enter in the search box.
	 *
	 * ```tsx
	 * const [q, setQ] = useState(''); const [i, setI] = useState(0); const [n, setN] = useState(0);
	 * <SearchBar value={q} onChange={v => { setQ(v); setI(0); }} />
	 * <ButtonAction label="Next" onClick={() => n > 0 && setI((i + 1) % n)} /> // previous: (i - 1 + n) % n, the wrap is the caller's
	 * <span>{n === 0 ? 'no matches' : `${i + 1} of ${n}`}</span>
	 * <LogPane lines={lines} search="external" query={q} activeMatch={i} onActiveMatchChange={setI} onMatchCountChange={setN} />
	 * ```
	 */
	search?: boolean | 'external';
	/** 'highlight' (default) marks the matches and keeps every line; 'filter' shows only the lines with a match. Needs `search`. */
	searchMode?: 'highlight' | 'filter';
	/**
	 * The search text: literal, case-insensitive. Needs `search`. With 'external' it is the only way to search. With true it makes the
	 * search box controlled: it shows this value, typing calls `onQueryChange` and the pane searches the new text only when the caller
	 * passes it back. Not given: the search box keeps its own text.
	 */
	query?: string;
	/** Called with the text typed in the search box (`search` true). Not called with 'external': the caller owns the input there. */
	onQueryChange?: (query: string) => void;
	/**
	 * Called with the number of matches of the query: once after the first commit (0 when there is no query), then after each commit in
	 * which the count changed (not on every render, and the DOM already shows that commit). Over the lines shown (see `maxLines`), every
	 * match counted, also the ones beyond the 500 that are highlighted.
	 */
	onMatchCountChange?: (total: number) => void;
	/**
	 * The active match, 0-based among ALL the matches, in the order of the lines. Giving it makes it controlled: the caller moves by passing
	 * another index (next is `(i + 1) % total`, previous `(i - 1 + total) % total`: wrapping is the caller's job) and the pane scrolls to the
	 * match, as for Enter in the search box. The pane also scrolls to the first match when the search text changes (`query`, applied). An
	 * index beyond the last match is clamped to it and reported with `onActiveMatchChange`; the caller passing back that index is not a
	 * move: the pane does not scroll and keeps following. Not a non-negative integer: one dev warning, ignored. Not given: the pane keeps
	 * its own index (the first match with 'external'). With `search` true and no `onActiveMatchChange` the search box could not move: one
	 * dev warning.
	 */
	activeMatch?: number;
	/**
	 * Called with the index the pane itself moved to: the search box (Enter, previous, next; 0 once a new query has been applied) or a
	 * clamp when the matches became fewer than the index. Not called when the caller changed `activeMatch`. With a controlled `activeMatch` the caller decides
	 * whether the pane goes there.
	 */
	onActiveMatchChange?: (index: number) => void;
	/**
	 * 'bordered' (default) is the framed pane: border, rounded corners and the surface of the page. 'bare' has none of the three, for a
	 * pane that sits flush in a frame the host draws (the separation under the toolbar stays).
	 */
	variant?: 'bordered' | 'bare';
	/**
	 * Added to the classes of the text of every line (the text only: not the prefix, not a detail): a size, a colour, a font weight. The
	 * highlight marks keep their own classes (their own text colour token), so a colour class here does not change their contrast. The
	 * marks are inside that element: an opacity, a filter or a blend mode on it also acts on them. Use a colour class, not an opacity.
	 */
	textClassName?: string;
	/**
	 * true fills the viewport height from the pane down: `calc(100vh - fillOffset)`. 'parent' fills the box of its parent instead
	 * (`h-full min-h-0`): the parent needs a definite height, or is a flex column and the pane sits in a `min-h-0 flex-1` wrapper.
	 * Ignored when `height` is given. Default false: the pane is as tall as its lines, up to 75vh.
	 */
	fillHeight?: boolean | 'parent';
	/** What on the page is not the pane when it fills the viewport (the chrome above it, the padding below it): a number of pixels or a CSS length like "7.75rem". Default 0. Only with `fillHeight` true. */
	// violations-suppress: ts/no-union-with-string a length is a number of pixels or any CSS length text: not a closed set
	fillOffset?: number | string;
	/** A fixed height: a number of pixels or a CSS length ("20rem", "50vh"). */
	// violations-suppress: ts/no-union-with-string a length is a number of pixels or any CSS length text: not a closed set
	height?: number | string;
	/** Shown before the text of a line, not part of the text (not searched, not highlighted): a time, a level, a line number. `index` is the position in `lines`. Must be cheap: called for every shown line on every render of the pane (each appended line, each key typed in the search box, each toggle of a detail). */
	renderLinePrefix?: (line: LogPaneLine, index: number) => React.ReactNode;
	/** Shown under a line when the reader expands it. A line for which it returns nothing (null, undefined, false) has no expand button. Same cost warning as `renderLinePrefix`. */
	renderLineDetail?: (line: LogPaneLine, index: number) => React.ReactNode;
	/**
	 * Replaces how the text of a line is drawn (the default cuts it into text and `<mark>` parts): to make links, to colour a level.
	 * `text` is the text as the pane shows and searches it (escape sequences stripped when `stripAnsi`). `matchRanges` are the matches of
	 * the query that are highlighted in this line, as [start, end) positions in `text` (at most 500 over the whole pane, around the active
	 * match, like the default marks; empty without a query). `activeRange` is the range of the active match when it is in this line, else
	 * null. The callback draws the highlight itself: one that ignores the ranges shows none.
	 *
	 * The active range must be drawn in an element carrying `data-active="true"` (the first one in the line is the scroll target): the pane
	 * scrolls to that element when the active match changes, and warns once in development when there is none. Put `aria-current="true"`
	 * on one element only.
	 *
	 * It returns a node: null, text, a number, a boolean, an element, or an array of those (null draws nothing). Undefined or anything else
	 * gets one dev warning and the line is drawn the default way, as does a callback that throws, and an element that throws while React
	 * draws it (caught by an error boundary around the line). Same cost warning as `renderLinePrefix`, and it must never build HTML from
	 * `text`. Not a DSL key (it is not `(node, ctx)`): set it from code.
	 */
	renderLineText?: (text: string, matchRanges: ReadonlyArray<readonly [number, number]>, activeRange?: readonly [number, number] | null) => React.ReactNode;
	/** Shown instead of the lines when `lines` is empty. Default "No lines." When there are lines and the filter (`searchMode` 'filter') hides all of them the pane says "No matching lines." whatever this is. */
	emptyText?: React.ReactNode;
	/**
	 * Brings a line into view (the pane scrolls, never the page around it) and stops following: a number is a position in `lines`, a string
	 * is the `id` of a line. One shot per value: giving the same value again does nothing, so to scroll to the same line again the caller
	 * sets it to undefined and then to the value again (or to another line). A line that is not shown (hidden by `maxLines`, filtered out by
	 * the search, not arrived yet) is waited for: the pane scrolls when it appears, once.
	 */
	// violations-suppress: ts/no-union-with-string a position, or the free text of a line id: not a closed set
	scrollToLine?: number | string;
	/** Removes terminal escape sequences from the text before it is shown and searched. Default true. The text is always rendered as text, never as HTML. */
	stripAnsi?: boolean;
	/** Shows only the newest `maxLines` lines, with a notice for the others. A positive integer, or Infinity for no limit (every line is a DOM node: a huge number is slow). Default 5000. */
	maxLines?: number;
}

const DEFAULT_MAX_LINES = 5000;
const DEFAULT_LABEL = 'Log';
// How far from the bottom still counts as "at the bottom": a fractional scroll height and the browser clamping scrollTop make an exact comparison flicker.
const BOTTOM_SLACK_PX = 20;
const BORDERED_CLASS = 'rounded border border-border bg-surface';
const NO_LINES_TEXT = 'No lines.';
const NO_MATCHING_LINES_TEXT = 'No matching lines.';
const TOOLBAR_CLASS = 'flex flex-wrap items-center gap-2 border-b border-border bg-muted-bg px-3 py-1.5 text-xs text-content';
const NOTICE_CLASS = 'border-b border-border bg-muted-bg px-3 py-1 text-xs text-content';
const LOG_CLASS = 'min-h-0 flex-1 overflow-auto bg-bg p-3 font-mono text-sm text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary-solid)]';
// Highlighted matches are capped: a one-letter query over thousands of lines would otherwise build tens of thousands of <mark> nodes per key typed.
const MAX_MARKS = 500;
const LENGTH_RE = /^(?:\d+|\d*\.\d+)(?:px|rem|em|ch|vh|vw|svh|lvh|dvh|%)$/;
// A bare pane has no surface of its own: the log shows the one of the host.
const LOG_BARE_CLASS = LOG_CLASS.replace(' bg-bg', '');

interface Entry {
	/** Unique in the list, stable while the line stays at the same position (or keeps its id). */
	key: string;
	/** Position in the `lines` prop. */
	index: number;
	line: LogPaneLine;
	/** What is shown and searched: the text without its escape sequences when asked. */
	text: string;
}

const describeType = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The newest `limit` lines as entries, and how many older ones were left out. Never throws, whatever `lines` holds. */
function prepare(lines: unknown, limit: number, strip: boolean, previous: ReadonlyMap<string, string>): { entries: Entry[]; hidden: number; stripped: Map<string, string> } {
	const stripped = new Map<string, string>();
	if (!Array.isArray(lines)) {
		reportAuthoringMistake(`LogPane: lines must be an array of strings or { id?, text } objects, received ${describeType(lines)}; nothing is shown.`);
		return { entries: [], hidden: 0, stripped };
	}
	const start = Math.max(0, lines.length - limit);
	const seen = new Set<string>();
	const entries: Entry[] = [];
	let badLine = false;
	let badId = false;
	let duplicateId = false;
	for (let i = start; i < lines.length; i++) {
		const item: unknown = lines[i];
		let raw: unknown;
		let id: string | undefined;
		if (typeof item === 'string') {
			raw = item;
		} else if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
			raw = (item as { text?: unknown }).text;
			const candidate = (item as { id?: unknown }).id;
			if (typeof candidate === 'string') {
				id = candidate;
			} else if (candidate !== undefined) {
				badId = true;
			}
		}
		if (typeof raw !== 'string') {
			badLine = true;
			raw = '';
		}
		const text = raw as string;
		let key = `i${i}`;
		if (id !== undefined) {
			if (seen.has(id)) {
				duplicateId = true;
			} else {
				seen.add(id);
				key = `d${id}`;
			}
		}
		entries.push({ key, index: i, line: id === undefined ? { text } : { id, text }, text: strip ? cleaned(text, previous, stripped) : text });
	}
	if (badLine) {
		reportAuthoringMistake('LogPane: each line must be a string or an object with a string text; any other value is shown as an empty line.');
	}
	if (badId) {
		reportAuthoringMistake('LogPane: the id of a line must be a string; any other id is ignored.');
	}
	if (duplicateId) {
		reportAuthoringMistake('LogPane: line ids must be unique; a repeated id is ignored for that line (its position is its key).');
	}
	return { entries, hidden: start, stripped };
}

/** The text without escape sequences: text with none is returned as it is, the rest is looked up in what the previous pass already stripped. */
function cleaned(text: string, previous: ReadonlyMap<string, string>, next: Map<string, string>): string {
	if (!text.includes(String.fromCharCode(27))) {
		return text;
	}
	const known = next.get(text) ?? previous.get(text) ?? stripAnsi(text);
	next.set(text, known);
	return known;
}

/** Every case-insensitive, literal occurrence of the pattern in the text, as [start, end) pairs. */
function findAll(text: string, re: RegExp): Array<[number, number]> {
	const found: Array<[number, number]> = [];
	re.lastIndex = 0;
	let m: RegExpExecArray | null;
	while ((m = re.exec(text)) !== null) {
		found.push([m.index, m.index + m[0].length]);
	}
	return found;
}

/** A CSS length from a number of pixels or a length string; null (after one warning) for anything else. */
function toLength(value: unknown, prop: string): string | null {
	if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
		return `${value}px`;
	}
	if (typeof value === 'string' && LENGTH_RE.test(value.trim())) {
		return value.trim();
	}
	reportAuthoringMistake(`LogPane: ${prop} must be a number of pixels or a CSS length like "20rem", received ${typeof value === 'string' ? `"${value}"` : describeType(value)}; it is ignored.`);
	return null;
}

/**
 * Scrolls the pane, and only the pane, so that the element is in view: 'nearest' moves as little as possible, 'center' puts it in the middle.
 * Not `scrollIntoView`, which also scrolls every ancestor (typing in the search box would move the host page). Returns whether it moved.
 */
function revealInPane(pane: HTMLElement, el: Element, block: 'nearest' | 'center'): void {
	const paneBox = pane.getBoundingClientRect();
	const box = el.getBoundingClientRect();
	const top = box.top - paneBox.top + pane.scrollTop;
	const view = pane.clientHeight;
	let next: number;
	if (block === 'center') {
		next = top - (view - box.height) / 2;
	} else if (top < pane.scrollTop) {
		next = top;
	} else if (top + box.height > pane.scrollTop + view) {
		next = top + box.height - view;
	} else {
		return;
	}
	pane.scrollTop = Math.max(0, next);
}

/** What a render slot gives for a line; a slot that throws is reported once and shows nothing. */
function callSlot(slot: unknown, name: string, line: LogPaneLine, index: number): React.ReactNode {
	if (slot === undefined) {
		return null;
	}
	if (typeof slot !== 'function') {
		reportAuthoringMistake(`LogPane: ${name} must be a function, received ${describeType(slot)}; it is ignored.`);
		return null;
	}
	try {
		return (slot as (l: LogPaneLine, i: number) => React.ReactNode)(line, index);
	} catch (error) {
		reportAuthoringMistake(`LogPane: ${name} threw (${String(error)}); nothing is shown for that line.`);
		return null;
	}
}

/** What of a value React cannot draw, as a word for the warning (the first such part of an array); null when every part can be drawn. */
function undrawable(node: unknown): string | null {
	if (node === null || typeof node === 'string' || typeof node === 'number' || typeof node === 'boolean' || React.isValidElement(node)) {
		return null;
	}
	if (Array.isArray(node)) {
		for (const part of node) {
			const bad = undrawable(part);
			if (bad !== null) {
				return bad;
			}
		}
		return null;
	}
	return describeType(node);
}

/** What `renderLineText` gives for a line, or undefined when the line is to be drawn the default way (the slot threw, or gave what React cannot draw: reported once). */
function callTextSlot(slot: unknown, text: string, ranges: ReadonlyArray<readonly [number, number]>, activeRange: readonly [number, number] | null): { node: React.ReactNode } | undefined {
	try {
		const node: unknown = (slot as NonNullable<LogPaneProps['renderLineText']>)(text, ranges, activeRange);
		const bad = undrawable(node);
		if (bad !== null) {
			reportAuthoringMistake(`LogPane: renderLineText returned ${bad}, which React cannot draw (return null to show nothing); the line is drawn the default way.`);
			return undefined;
		}
		return { node: node as React.ReactNode };
	} catch (error) {
		reportAuthoringMistake(`LogPane: renderLineText threw (${String(error)}); the line is drawn the default way.`);
		return undefined;
	}
}

/** Around what `renderLineText` returned: an element of the caller that throws while React draws it must not take the pane down. The line is drawn the default way. */
class LineTextBoundary extends React.Component<{ children: React.ReactNode; fallback: () => React.ReactNode }, { failed: boolean }> {
	state = { failed: false };

	static getDerivedStateFromError(): { failed: boolean } {
		return { failed: true };
	}

	componentDidCatch(error: unknown): void {
		reportAuthoringMistake(`LogPane: renderLineText drew an element that threw (${String(error)}); the line is drawn the default way.`);
	}

	render(): React.ReactNode {
		return this.state.failed ? this.props.fallback() : this.props.children;
	}
}

const hasNode = (node: React.ReactNode): boolean => node !== null && node !== undefined && node !== false && node !== '';

/** The matches of a line that get a highlight: those inside the window (see MAX_MARKS), and where the active one is among them (-1 for none). */
function markedRanges(ranges: Array<[number, number]>, firstOccurrence: number, activeOccurrence: number, window: [number, number]): { marked: Array<[number, number]>; active: number } {
	const marked: Array<[number, number]> = [];
	let active = -1;
	ranges.forEach(([from, to], j) => {
		const occurrence = firstOccurrence + j;
		if (occurrence < window[0] || occurrence >= window[1]) {
			return;
		}
		if (occurrence === activeOccurrence) {
			active = marked.length;
		}
		marked.push([from, to]);
	});
	return { marked, active };
}

/** The text of a line cut into plain and marked parts. Parts are React text nodes or <mark> elements: nothing is ever parsed as HTML. */
function highlighted(entry: Entry, marked: Array<[number, number]>, activeIndex: number): React.ReactNode[] {
	const parts: React.ReactNode[] = [];
	let at = 0;
	marked.forEach(([from, to], j) => {
		if (from > at) {
			parts.push(entry.text.slice(at, from));
		}
		const active = j === activeIndex;
		parts.push(
			<mark
				key={j}
				data-active={active ? 'true' : undefined}
				// Not colour alone: the active match is also underlined and named to assistive technology.
				aria-current={active ? 'true' : undefined}
				className={active ? 'rounded-sm bg-primary font-semibold text-on-primary underline decoration-2 underline-offset-2' : 'rounded-sm bg-warning/40 text-content'}
			>
				{entry.text.slice(from, to)}
			</mark>,
		);
		at = to;
	});
	if (at < entry.text.length) {
		parts.push(entry.text.slice(at));
	}
	return parts;
}

/**
 * A pane that shows the lines it is given (a log, a console output, a build trace) as plain text, with a follow toggle that keeps the
 * newest line in view, optional search with highlighting, a height that fills the viewport or is fixed, and two slots per line (a prefix
 * and an expandable detail). It does not fetch, stream or store anything: the caller owns the lines and appends to them.
 *
 * Accessibility: the lines are a `role="log"` region named by `ariaLabel`, focusable so the keyboard can scroll it, and announced only when
 * `ariaLive` is 'polite'. Follow is a toggle button (`aria-pressed`). Search: Enter goes to the next match, Shift+Enter to the previous
 * one, and the count ("3 of 12", "no matches") is a status message.
 *
 * Follow: the reader scrolling away from the bottom turns it off, scrolling back to the bottom (or the toggle) turns it on. Moving to a
 * search match or to `scrollToLine` turns it off too, otherwise the next appended line would take the reader away from it.
 *
 * Search: literal (a query like "a.b(" matches that text), case-insensitive, over the lines the pane shows. When older lines are hidden by
 * `maxLines` the count says so. Typing a query or pressing next/previous goes to the match (the first one when the query changes).
 * With `search="external"` the caller draws the search UI and drives the pane with `query` and `activeMatch`.
 *
 * @registryCategory composite
 * @registryTags log console lines follow search tail
 */
export function LogPane({
	lines,
	ariaLabel,
	ariaLive = 'off',
	follow: followProp,
	defaultFollow = true,
	onFollowChange,
	showFollowToggle = true,
	search = false,
	searchMode = 'highlight',
	query,
	onQueryChange,
	onMatchCountChange,
	activeMatch: activeMatchProp,
	onActiveMatchChange,
	variant = 'bordered',
	textClassName,
	fillHeight = false,
	fillOffset,
	height,
	renderLinePrefix,
	renderLineDetail,
	renderLineText,
	emptyText,
	scrollToLine,
	stripAnsi: strip = true,
	maxLines = DEFAULT_MAX_LINES,
}: LogPaneProps): React.ReactElement {
	const baseId = useId();
	const logId = `${baseId}-log`;
	const logRef = useRef<HTMLDivElement>(null);

	// --- Props that can be odd -------------------------------------------------------------------------------------------------
	let limit = DEFAULT_MAX_LINES;
	if (maxLines === Infinity || (typeof maxLines === 'number' && Number.isInteger(maxLines) && maxLines > 0)) {
		limit = maxLines;
	} else {
		reportAuthoringMistake(`LogPane: maxLines must be a positive integer or Infinity, received ${typeof maxLines === 'number' ? String(maxLines) : describeType(maxLines)}; using ${DEFAULT_MAX_LINES}.`);
	}
	let name = DEFAULT_LABEL;
	if (typeof ariaLabel === 'string' && ariaLabel.trim() !== '') {
		name = ariaLabel;
	} else if (ariaLabel !== undefined) {
		reportAuthoringMistake(`LogPane: ariaLabel must be non-empty text, received ${describeType(ariaLabel)}; using "${DEFAULT_LABEL}".`);
	}
	let live: 'off' | 'polite' = 'off';
	if (ariaLive === 'polite') {
		live = 'polite';
	} else if (ariaLive !== 'off') {
		reportAuthoringMistake(`LogPane: ariaLive must be 'off' or 'polite', received ${describeType(ariaLive)}; using 'off'.`);
	}
	let filterMode = false;
	if (searchMode === 'filter') {
		filterMode = true;
	} else if (searchMode !== 'highlight') {
		reportAuthoringMistake(`LogPane: searchMode must be 'highlight' or 'filter', received ${describeType(searchMode)}; using 'highlight'.`);
	}
	const stripEscapes = strip !== false;
	let followToggle = true;
	if (showFollowToggle === false) {
		followToggle = false;
	} else if (showFollowToggle !== true) {
		reportAuthoringMistake(`LogPane: showFollowToggle must be true or false, received ${describeType(showFollowToggle)}; the follow chip is shown.`);
	}
	const internalSearch = search === true;
	const searchOn = internalSearch || search === 'external';
	if (!searchOn && search !== false) {
		reportAuthoringMistake(`LogPane: search must be true, false or 'external', received ${typeof search === 'string' ? `"${search}"` : describeType(search)}; the search is off.`);
	}
	let bare = false;
	if (variant === 'bare') {
		bare = true;
	} else if (variant !== 'bordered') {
		reportAuthoringMistake(`LogPane: variant must be 'bordered' or 'bare', received ${typeof variant === 'string' ? `"${variant}"` : describeType(variant)}; using 'bordered'.`);
	}
	let textClass = 'min-h-5 whitespace-pre';
	if (typeof textClassName === 'string') {
		textClass = textClassName.trim() === '' ? textClass : `${textClass} ${textClassName.trim()}`;
	} else if (textClassName !== undefined) {
		reportAuthoringMistake(`LogPane: textClassName must be text (CSS classes), received ${describeType(textClassName)}; it is ignored.`);
	}
	let textSlot: LogPaneProps['renderLineText'];
	if (typeof renderLineText === 'function') {
		textSlot = renderLineText;
	} else if (renderLineText !== undefined) {
		reportAuthoringMistake(`LogPane: renderLineText must be a function, received ${describeType(renderLineText)}; it is ignored.`);
	}

	// --- Lines -----------------------------------------------------------------------------------------------------------------
	// What was stripped on the last pass: a new array holding the same lines (the caller appends by copying) is not stripped again.
	const strippedRef = useRef<ReadonlyMap<string, string>>(new Map());
	const { entries, hidden } = useMemo(() => {
		const result = prepare(lines, limit, stripEscapes, strippedRef.current);
		strippedRef.current = result.stripped;
		return result;
	}, [lines, limit, stripEscapes]);

	// --- Search ----------------------------------------------------------------------------------------------------------------
	// The text is the caller's when `query` is given (controlled), else the search box keeps it.
	const [innerQuery, setInnerQuery] = useState('');
	let queryControlled = false;
	if (query !== undefined) {
		if (typeof query !== 'string') {
			reportAuthoringMistake(`LogPane: query must be text, received ${describeType(query)}; it is ignored.`);
		} else if (!searchOn) {
			reportAuthoringMistake('LogPane: query has no effect without search; it is ignored.');
		} else {
			queryControlled = true;
			if (internalSearch && typeof onQueryChange !== 'function') {
				reportAuthoringMistake('LogPane: query is given without onQueryChange: typing in the search box changes nothing. Give onQueryChange, or search="external" when the caller owns the input.');
			}
		}
	}
	if (search === 'external' && query === undefined) {
		reportAuthoringMistake("LogPane: search='external' needs query, the text to search; without it nothing is searched.");
	}
	const queryText = queryControlled ? (query as string) : innerQuery;
	// The index is the caller's when `activeMatch` is a position (controlled), else the pane keeps it.
	// The index the pane keeps itself belongs to the text it was set for: another applied text starts again at the first match (set while
	// rendering, so that no frame shows the old index on the new text).
	const [activeAt, setActiveAt] = useState({ query: queryText, index: 0 });
	if (activeAt.query !== queryText) {
		setActiveAt({ query: queryText, index: 0 });
	}
	const active = activeAt.query === queryText ? activeAt.index : 0;
	let activeControlled = false;
	if (activeMatchProp !== undefined) {
		if (typeof activeMatchProp === 'number' && Number.isInteger(activeMatchProp) && activeMatchProp >= 0) {
			activeControlled = true;
			if (!searchOn) {
				reportAuthoringMistake('LogPane: activeMatch has no effect without search.');
			} else if (internalSearch && typeof onActiveMatchChange !== 'function') {
				reportAuthoringMistake('LogPane: activeMatch is given to the built-in search without onActiveMatchChange: Next, Previous and Enter change nothing. Give onActiveMatchChange, or search="external" when the caller owns the navigation.');
			}
		} else {
			reportAuthoringMistake(`LogPane: activeMatch must be a non-negative integer (a 0-based position among the matches), received ${typeof activeMatchProp === 'number' ? String(activeMatchProp) : describeType(activeMatchProp)}; it is ignored.`);
		}
	}
	const requested = activeControlled ? (activeMatchProp as number) : active;
	// Bumped when the reader asks to go to a match (typing, next, previous): the effect below scrolls then, not when lines are appended.
	const [navigation, setNavigation] = useState(0);
	const searching = searchOn && queryText !== '';

	const matches = useMemo(() => {
		if (!searching) {
			return null;
		}
		const re = new RegExp(escapeRegExp(queryText), 'gi');
		const ranges = new Map<string, Array<[number, number]>>();
		const first = new Map<string, number>();
		let total = 0;
		for (const entry of entries) {
			const found = findAll(entry.text, re);
			if (found.length > 0) {
				ranges.set(entry.key, found);
				first.set(entry.key, total);
				total += found.length;
			}
		}
		return { ranges, first, total };
	}, [entries, queryText, searching]);

	const total = matches?.total ?? 0;
	// The index can outlive the matches it pointed at (lines trimmed, query narrowed): stay on the last one.
	const current = total === 0 ? -1 : Math.min(requested, total - 1);
	const visible = useMemo(() => (filterMode && matches !== null ? entries.filter(e => matches.ranges.has(e.key)) : entries), [entries, matches, filterMode]);

	// The matches that get a <mark>: at most MAX_MARKS, around the active one. The count stays exact.
	const windowStart = Math.max(0, Math.min(current - MAX_MARKS / 2, total - MAX_MARKS));
	const markWindow: [number, number] = [windowStart, windowStart + MAX_MARKS];

	// The pane moves by itself (the search box): a controlling caller is asked, and decides.
	const goTo = (next: number): void => {
		if (!activeControlled) {
			setActiveAt({ query: queryText, index: next });
		}
		setNavigation(n => n + 1);
		if (typeof onActiveMatchChange === 'function') {
			onActiveMatchChange(next);
		}
	};

	// The caller is told when the number of matches changes, and when the index it gave is beyond the last match. Latest callbacks, no re-run for a new function.
	const onMatchCountChangeRef = useRef(onMatchCountChange);
	onMatchCountChangeRef.current = onMatchCountChange;
	const onActiveMatchChangeRef = useRef(onActiveMatchChange);
	onActiveMatchChangeRef.current = onActiveMatchChange;
	// Not 0: the first commit always tells the caller the count, even when it is 0.
	const reportedTotal = useRef(-1);
	useEffect(() => {
		if (reportedTotal.current === total) {
			return;
		}
		reportedTotal.current = total;
		if (typeof onMatchCountChangeRef.current === 'function') {
			onMatchCountChangeRef.current(total);
		}
	}, [total]);
	const clampedTo = total > 0 && requested > total - 1 ? total - 1 : -1;
	const reportedClamp = useRef('');
	// The index the pane asked for after a clamp: the caller passing it back is not the caller moving to a match.
	const askedClamp = useRef(-1);
	useEffect(() => {
		if (clampedTo < 0) {
			reportedClamp.current = '';
			return;
		}
		const key = `${requested}>${clampedTo}`;
		if (reportedClamp.current === key) {
			return;
		}
		reportedClamp.current = key;
		askedClamp.current = clampedTo;
		if (typeof onActiveMatchChangeRef.current === 'function') {
			onActiveMatchChangeRef.current(clampedTo);
		}
	}, [clampedTo, requested]);
	// Applying another search text, in the built-in search, puts the index back to the first match: the caller is told.
	const appliedQuery = useRef(queryText);
	useEffect(() => {
		if (appliedQuery.current === queryText) {
			return;
		}
		appliedQuery.current = queryText;
		if (internalSearch && typeof onActiveMatchChangeRef.current === 'function') {
			onActiveMatchChangeRef.current(0);
		}
	}, [queryText, internalSearch]);

	// --- Follow ----------------------------------------------------------------------------------------------------------------
	const controlled = typeof followProp === 'boolean';
	if (followProp !== undefined && !controlled) {
		reportAuthoringMistake(`LogPane: follow must be true or false, received ${describeType(followProp)}; the pane keeps its own state.`);
	}
	const [innerFollow, setInnerFollow] = useState(defaultFollow !== false);
	const following = controlled ? followProp : innerFollow;
	// The last value the parent was told, or was given: a burst of scroll events reports one transition, not one call per event.
	const lastReported = useRef(following);
	const seenFollowing = useRef(following);
	if (seenFollowing.current !== following) {
		seenFollowing.current = following;
		lastReported.current = following;
	}

	const report = useCallback((next: boolean): void => {
		lastReported.current = next;
		if (!controlled) {
			setInnerFollow(next);
		}
		if (typeof onFollowChange === 'function') {
			onFollowChange(next);
		}
	}, [controlled, onFollowChange]);
	// What the pane decides by itself (scrolling, going to a match or a line) reports transitions only.
	const requestFollow = useCallback((next: boolean): void => {
		if (lastReported.current !== next) {
			report(next);
		}
	}, [report]);
	// The effects below run on their own schedule and must not be re-run because the parent passed a new callback.
	const requestFollowRef = useRef(requestFollow);
	requestFollowRef.current = requestFollow;

	// The scroll events of the pane own scrolls (following, going to a match, the browser clamping the position when the content got
	// shorter) arrive after the fact and say "at the bottom": they are not the reader coming back. `ownScroll` is where the pane left the
	// view; the one event that reports that position is skipped.
	const knownTop = useRef(0);
	const ownScroll = useRef<number | null>(null);
	const settle = (el: HTMLElement): void => {
		if (el.scrollTop !== knownTop.current) {
			knownTop.current = el.scrollTop;
			ownScroll.current = el.scrollTop;
		}
	};

	const handleScroll = (): void => {
		const el = logRef.current;
		if (!el) {
			return;
		}
		const top = el.scrollTop;
		const own = ownScroll.current;
		knownTop.current = top;
		ownScroll.current = null;
		if (own !== null && Math.abs(top - own) < 1) {
			return;
		}
		requestFollow(el.scrollHeight - top - el.clientHeight < BOTTOM_SLACK_PX);
	};

	// --- Expanded details ------------------------------------------------------------------------------------------------------
	const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
	const toggleOpen = (key: string): void => {
		setOpen(prev => {
			const next = new Set(prev);
			if (!next.delete(key)) {
				next.add(key);
			}
			return next;
		});
	};

	// --- Effects ---------------------------------------------------------------------------------------------------------------
	// Stays at the bottom while following: when lines are appended, when follow is turned on, when a detail opens at the bottom. In the
	// layout phase, so that the lines are never painted one frame above the bottom.
	useLayoutEffect(() => {
		const el = logRef.current;
		if (!el) {
			return;
		}
		if (following) {
			el.scrollTop = el.scrollHeight;
		}
		settle(el);
		// `settle` only reads refs.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [following, visible, open]);

	// Goes to the active match when the reader asked for it (search box), or when the caller moved it (activeMatch) or changed the text (query).
	// Not the caller passing back the index the pane asked for after a clamp, which only says that the caller agrees.
	const navigationKey = `${navigation}|${searchOn ? queryText : ''}`;
	const handledNavigation = useRef(navigationKey);
	const handledRequested = useRef(requested);
	useEffect(() => {
		const navigated = handledNavigation.current !== navigationKey;
		const moved = activeControlled && handledRequested.current !== requested;
		const agreed = moved && requested === askedClamp.current;
		handledNavigation.current = navigationKey;
		handledRequested.current = requested;
		if (moved) {
			askedClamp.current = -1;
		}
		if (!navigated && (!moved || agreed)) {
			return;
		}
		const pane = logRef.current;
		// What a custom renderLineText draws for the active match carries data-active too: any element, not only a mark.
		const mark = pane?.querySelector('[data-active="true"]');
		if (!pane || !mark) {
			if (pane && textSlot !== undefined && current >= 0) {
				reportAuthoringMistake('LogPane: renderLineText did not draw the active match in an element with data-active="true", so the pane cannot scroll to it. Put the attribute on the element that holds the active range.');
			}
			return;
		}
		revealInPane(pane, mark, 'nearest');
		settle(pane);
		requestFollowRef.current(false);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [navigationKey, requested, activeControlled]);

	// scrollToLine: one prop, one effect. The target is looked for among the lines SHOWN (not hidden by maxLines, not filtered out), so the
	// effect fires when the line becomes visible. A value is handled once: `handled` is forgotten when the prop goes back to undefined.
	let targetKey: string | null = null;
	if (scrollToLine !== undefined && scrollToLine !== null) {
		if (typeof scrollToLine === 'number' && Number.isInteger(scrollToLine)) {
			targetKey = visible.find(e => e.index === scrollToLine)?.key ?? null;
		} else if (typeof scrollToLine === 'string') {
			targetKey = visible.find(e => e.line.id === scrollToLine)?.key ?? null;
		} else {
			reportAuthoringMistake(`LogPane: scrollToLine must be a position (integer) or a line id (text), received ${describeType(scrollToLine)}; it is ignored.`);
		}
	}
	const handledTarget = useRef<unknown>(undefined);
	useEffect(() => {
		if (scrollToLine === undefined || scrollToLine === null) {
			handledTarget.current = undefined;
			return;
		}
		const pane = logRef.current;
		if (targetKey === null || handledTarget.current === scrollToLine || !pane) {
			return;
		}
		const row = Array.from(pane.querySelectorAll('[data-log-line]')).find(n => n.getAttribute('data-log-line') === targetKey);
		if (!row) {
			return;
		}
		handledTarget.current = scrollToLine;
		revealInPane(pane, row, 'center');
		settle(pane);
		requestFollowRef.current(false);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [targetKey, scrollToLine]);

	// --- Size ------------------------------------------------------------------------------------------------------------------
	let style: React.CSSProperties | undefined;
	let sizeClass = 'max-h-[75vh]';
	let fill: boolean | 'parent' = false;
	if (fillHeight === true || fillHeight === 'parent') {
		fill = fillHeight;
	} else if (fillHeight !== false) {
		reportAuthoringMistake(`LogPane: fillHeight must be true, false or 'parent', received ${typeof fillHeight === 'string' ? `"${fillHeight}"` : describeType(fillHeight)}; it is ignored.`);
	}
	const fixed = height === undefined ? null : toLength(height, 'height');
	if (fixed !== null) {
		style = { height: fixed };
		sizeClass = '';
		if (fill !== false) {
			reportAuthoringMistake('LogPane: height and fillHeight are both set; height wins.');
		}
	} else if (fill === true) {
		const offset = fillOffset === undefined ? '0px' : (toLength(fillOffset, 'fillOffset') ?? '0px');
		style = { height: `calc(100vh - ${offset})` };
		sizeClass = '';
	} else if (fill === 'parent') {
		// The parent gives the height; min-h-0 lets the pane shrink below its lines inside a flex column.
		sizeClass = 'h-full min-h-0';
		if (fillOffset !== undefined) {
			reportAuthoringMistake("LogPane: fillOffset has no effect with fillHeight 'parent' (the parent gives the height).");
		}
	} else if (fillOffset !== undefined) {
		reportAuthoringMistake('LogPane: fillOffset has no effect without fillHeight.');
	}

	// --- Render ----------------------------------------------------------------------------------------------------------------
	const notes = [hidden > 0 ? 'shown lines only' : '', total > MAX_MARKS ? `${MAX_MARKS} highlighted` : ''].filter(Boolean);
	const matchStatus = !searching ? '' : total === 0 ? 'no matches' : `${current + 1} of ${total}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}`;

	return (
		<div className={['flex min-h-0 flex-col', bare ? '' : BORDERED_CLASS, 'text-content', sizeClass].filter(Boolean).join(' ')} style={style}>
			{(internalSearch || followToggle) && (
				<div className={TOOLBAR_CLASS}>
					{internalSearch && (
						<>
							<SearchBar
								value={queryText}
								onChange={value => {
									if (!queryControlled) {
										setInnerQuery(value);
									}
									if (typeof onQueryChange === 'function') {
										onQueryChange(value);
									}
									// The pane goes to the first match when this text is the one applied (see the effects), not before: a caller may refuse it or apply it later.
								}}
								debounceMs={0}
								size="sm"
								ariaLabel="Search the log"
								placeholder="Search"
								ariaControls={logId}
								onKeyDown={e => {
									if (e.key !== 'Enter') {
										return;
									}
									// Enter never reaches a form around the pane, whatever the search found; and the Enter that confirms an input method
									// composition is not a request to move.
									e.preventDefault();
									if (total > 0 && !e.nativeEvent.isComposing) {
										goTo(e.shiftKey ? (current - 1 + total) % total : (current + 1) % total);
									}
								}}
							/>
							<IconButton
								icon={<ChevronUp size={14} aria-hidden="true" />}
								aria-label="Previous match"
								size="icon-xs"
								disabled={total === 0}
								onClick={() => goTo((current - 1 + total) % total)}
							/>
							<IconButton
								icon={<ChevronDown size={14} aria-hidden="true" />}
								aria-label="Next match"
								size="icon-xs"
								disabled={total === 0}
								onClick={() => goTo((current + 1) % total)}
							/>
							<span role="status">{matchStatus}</span>
						</>
					)}
					{followToggle && (
						<div className="ml-auto">
							<ChipButton
								active={following}
								onClick={() => report(!following)}
								title={following ? 'Following: new lines scroll into view. Click to stop.' : 'Paused: click to follow new lines.'}
							>
								<span className="inline-flex items-center gap-1">
									<ArrowDown size={12} aria-hidden="true" />
									Follow
								</span>
							</ChipButton>
						</div>
					)}
				</div>
			)}
			{hidden > 0 && (
				<div className={NOTICE_CLASS}>
					{hidden} older {hidden === 1 ? 'line' : 'lines'} hidden
				</div>
			)}
			<div
				ref={logRef}
				id={logId}
				role="log"
				aria-label={name}
				aria-live={live}
				tabIndex={0}
				onScroll={handleScroll}
				className={bare ? LOG_BARE_CLASS : LOG_CLASS}
			>
				{visible.length === 0 ? (
					<span className="text-muted">{filterMode && searching && entries.length > 0 ? NO_MATCHING_LINES_TEXT : emptyText === undefined ? NO_LINES_TEXT : emptyText}</span>
				) : (
					visible.map(entry => {
						const ranges = matches?.ranges.get(entry.key);
						// What is highlighted in this line: the matches in the window, and which one is the active one.
						const shown = ranges === undefined ? null : markedRanges(ranges, matches?.first.get(entry.key) ?? 0, current, markWindow);
						const custom = textSlot === undefined ? undefined : callTextSlot(textSlot, entry.text, shown?.marked ?? [], shown !== null && shown.active >= 0 ? shown.marked[shown.active] : null);
						const defaultText = (): React.ReactNode => (shown === null ? entry.text : highlighted(entry, shown.marked, shown.active));
						const prefix = callSlot(renderLinePrefix, 'renderLinePrefix', entry.line, entry.index);
						const detail = callSlot(renderLineDetail, 'renderLineDetail', entry.line, entry.index);
						const expandable = hasNode(detail);
						const expanded = expandable && open.has(entry.key);
						const detailId = `${baseId}-detail-${entry.index}`;
						return (
							<div key={entry.key} data-log-line={entry.key}>
								<div className="flex items-start gap-2">
									{expandable && (
										<IconButton
											icon={expanded ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
											aria-label={expanded ? 'Hide details' : 'Show details'}
											// One tooltip card per expandable line would be thousands of them: the name is the aria-label.
											tooltip={false}
											aria-expanded={expanded}
											aria-controls={expanded ? detailId : undefined}
											size="icon-xs"
											onClick={() => toggleOpen(entry.key)}
										/>
									)}
									{hasNode(prefix) && <span className="shrink-0 select-none text-muted">{prefix}</span>}
									<span className={textClass}>
										{custom === undefined ? (
											defaultText()
										) : (
											<LineTextBoundary key={entry.text} fallback={defaultText}>
												{custom.node}
											</LineTextBoundary>
										)}
									</span>
								</div>
								{expanded && (
									<div id={detailId} className="ml-6 mt-1 border-l border-border pl-3 text-muted">
										{detail}
									</div>
								)}
							</div>
						);
					})
				)}
			</div>
		</div>
	);
}
