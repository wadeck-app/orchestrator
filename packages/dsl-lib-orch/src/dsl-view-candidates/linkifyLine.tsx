import type React from 'react';

// A link has to be built from text the caller does not control (a log): only http and https, only through the URL parser, only as an
// element with a href (React text children are never parsed as HTML). Other schemes are not links: `javascript:` and `data:` never,
// and file:/// paths or the routes of the host application are the business of the caller, who knows what they mean and whether it is
// safe to open them: add them here, deliberately, not by loosening the check.
const URL_RE = /https?:\/\/[^\s<>"'`]+/gi;
// What ends a sentence, not the address: "see https://a.test/x)."
const TRAILING_PUNCTUATION = '.,;:!?)]}';
const MARK_CLASS = 'rounded-sm bg-warning/40 text-content';
const ACTIVE_MARK_CLASS = 'rounded-sm bg-primary font-semibold text-on-primary underline decoration-2 underline-offset-2';

interface LinkSpan {
	start: number;
	end: number;
	href: string;
}

/** The candidate without the punctuation at its end: one scan from the end (a regular expression anchored at the end is quadratic on a long run of dots). */
function withoutTrailingPunctuation(candidate: string): string {
	let end = candidate.length;
	while (end > 0 && TRAILING_PUNCTUATION.includes(candidate[end - 1])) {
		end--;
	}
	return candidate.slice(0, end);
}

function linksIn(text: string): LinkSpan[] {
	const found: LinkSpan[] = [];
	for (const match of text.matchAll(URL_RE)) {
		const candidate = withoutTrailingPunctuation(match[0]);
		try {
			const url = new URL(candidate);
			if (url.protocol === 'http:' || url.protocol === 'https:') {
				found.push({ start: match.index, end: match.index + candidate.length, href: url.href });
			}
		} catch {
			// Not an address: left as text.
		}
	}
	return found;
}

/**
 * A `renderLineText` for LogPane: http(s) URLs become links, and the highlight the pane computes (`ranges`, `activeRange`) is drawn
 * inside and around them with the same classes as the pane's own marks. The active match is drawn in an element with
 * `data-active="true"`, which is what the pane scrolls to. A match that crosses the edge of a link is drawn in two pieces, one in the link
 * and one outside: both carry `data-active`, only the first carries `aria-current` (the scroll target, and one "current" for assistive technology).
 */
export function linkifyLine(text: string, ranges: ReadonlyArray<readonly [number, number]>, activeRange?: readonly [number, number] | null): React.ReactNode {
	let key = 0;
	let currentGiven = false;
	// The part [from, to) of the text, with the marks that fall in it.
	const piece = (from: number, to: number): React.ReactNode[] => {
		const parts: React.ReactNode[] = [];
		let at = from;
		for (const range of ranges) {
			const start = Math.max(range[0], from);
			const end = Math.min(range[1], to);
			if (start >= end || start < at) {
				continue;
			}
			if (start > at) {
				parts.push(text.slice(at, start));
			}
			const active = activeRange !== null && activeRange !== undefined && range[0] === activeRange[0] && range[1] === activeRange[1];
			const current = active && !currentGiven;
			if (current) {
				currentGiven = true;
			}
			parts.push(
				<mark key={key++} data-active={active ? 'true' : undefined} aria-current={current ? 'true' : undefined} className={active ? ACTIVE_MARK_CLASS : MARK_CLASS}>
					{text.slice(start, end)}
				</mark>,
			);
			at = end;
		}
		if (at < to) {
			parts.push(text.slice(at, to));
		}
		return parts;
	};
	const nodes: React.ReactNode[] = [];
	let at = 0;
	for (const link of linksIn(text)) {
		nodes.push(...piece(at, link.start));
		nodes.push(
			<a key={key++} href={link.href} target="_blank" rel="noopener noreferrer" className="underline">
				{piece(link.start, link.end)}
			</a>,
		);
		at = link.end;
	}
	nodes.push(...piece(at, text.length));
	return nodes;
}
