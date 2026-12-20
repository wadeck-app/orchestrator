import React from 'react';
import { reportAuthoringMistake } from './reportAuthoringMistake.js';

/**
 * @dsl-view-candidate status: ready-to-propose
 *
 * @fork
 * @upstream FloatingNoticeStack
 * @lacks a stack of notices pinned to a corner of the viewport above the page; NoticeList is an inline list and Toast has no actions
 * @considered NoticeList, Banner, Notice, ToastProvider, Card
 */
export interface FloatingStackProps {
	/** Accessible name of the region (read by a screen reader as it appears). */
	label: string;
	/** How the children sit across the column: `stretch` fills its width (cards), `end` keeps each at its own width on the corner side (a small button). @default 'stretch' */
	align?: 'stretch' | 'end';
	/** Which corner of the viewport the stack is pinned to. @default 'bottom-right' */
	corner?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
	children?: React.ReactNode;
}

// The positioning is the whole point of this fork: nothing in dsl-ui pins content to a corner of the viewport.
// The classes are written out in full: Tailwind reads the source text, a class built at runtime generates no rule.
// @formatter:off
const CORNER_CLS = {
	'bottom-right': 'bottom-4 right-4',
	'bottom-left':  'bottom-4 left-4',
	'top-right':    'top-4 right-4',
	'top-left':     'top-4 left-4',
} as const;
// @formatter:on
// The column itself lets clicks through: only what it holds takes them, so the empty width beside a small child never blocks the page below.
const STACK_CLS = 'pointer-events-none fixed z-50 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 [&>*]:pointer-events-auto';

/**
 * A column of notices pinned to a corner of the viewport, above the page. It renders only its children, inside a named
 * live region (`role="alert"` with `aria-live="polite"`: the content is announced when it appears, without cutting the
 * speech in progress). The region stays in the page when it is empty: a live region added together with its content is
 * often not announced, one that exists beforehand is.
 */
export function FloatingStack({ label, corner = 'bottom-right', align = 'stretch', children }: FloatingStackProps): React.ReactElement {
	if (typeof label !== 'string' || label.trim() === '') {
		reportAuthoringMistake('FloatingStack: `label` is empty, so the notice region has no accessible name. Give it a short name such as "Notifications".');
	}
	const place = CORNER_CLS[corner];
	if (place === undefined) {
		reportAuthoringMistake(`FloatingStack: unknown corner ${JSON.stringify(corner)}; use one of ${Object.keys(CORNER_CLS).join(', ')}. Falling back to bottom-right.`);
	}
	return (
		<div className={`${STACK_CLS} ${align === 'end' ? 'items-end' : ''} ${place ?? CORNER_CLS['bottom-right']}`} role="alert" aria-live="polite" aria-label={label}>
			{children}
		</div>
	);
}
