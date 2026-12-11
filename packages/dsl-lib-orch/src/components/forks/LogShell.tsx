import React from 'react';
import { ThemeScope } from '@wadeck-app/dsl-ui';
import { LOG_FILL_HEIGHT_CLASS } from '../log-fill-height.js';

/**
 * @fork
 * @upstream TerminalFrame
 * @lacks a dark terminal frame (its own palette in any app theme) with a toolbar row on top, a body that takes the rest of a viewport-sized box, and a reading-width or full-width choice; ThemeScope paints a palette but has no toolbar, no height and no width, Card is not a console
 * @considered ThemeScope, Card, LogPane, Section, SplitLayout
 */
export interface LogShellProps {
  /** Claims the viewport minus the log page's chrome (see log-fill-height.ts); otherwise a 75vh cap, so the pane still overflows and follows. */
  fill: boolean;
  /** The whole page width instead of the reading column. */
  wide: boolean;
  /** The toolbar row, on the terminal's own surface. */
  header: React.ReactNode;
  /** The body: a LogPane with `fillHeight: 'parent'` fills it. */
  children: React.ReactNode;
}

/**
 * The terminal palette, handed to dsl-ui's ThemeScope, which carries it AND the UA colour-scheme together (scrollbar, native select),
 * so the two cannot drift.
 *
 * Declared at module scope, not inline in the render, because changing a custom property invalidates computed style for the whole
 * subtree. A frozen object can never do that.
 */
// violations-suppress-start: tailwind/no-raw-color-class terminal/console pane must stay dark regardless of app theme; semantic surface tokens would invert on light mode
// @formatter:off
const TERMINAL_TOKENS: Record<string, string> = {
  '--color-surface': '#374151',
  '--color-bg': '#111827',
  '--color-content': '#e5e7eb',
  '--color-muted': '#9ca3af',
  '--color-muted-bg': '#4b5563',
  '--color-border': '#4b5563',
  '--color-bg-secondary': '#4b5563',
  '--color-primary': '#60a5fa',
  '--color-primary-solid': '#2563eb',
  '--color-primary-solid-hover': '#1d4ed8',
};
// min-h-0 lets the pane shrink inside a flex parent; without it a flex child is min-height:auto,
// never overflows, and follow-tail silently does nothing.
const BASE_CLS    = 'flex flex-col min-h-0';
// Fallback for hosts that give the widget no height: h-full would resolve to auto, so the pane would never overflow.
const CAPPED_CLS  = `${BASE_CLS} h-full max-h-[75vh]`;
// DSL sections stack in a plain space-y container rather than a flex column, so flex-1 would collapse to nothing here and the
// viewport has to be measured against instead.
const FILL_CLS    = `${BASE_CLS} ${LOG_FILL_HEIGHT_CLASS}`;
// Semantic tokens, resolved to the terminal palette by TERMINAL_TOKENS above.
const HEADER_CLS  = 'px-3 py-1.5 bg-surface text-muted text-xs rounded-t';
// The surface under the lines (the bare LogPane has none) and the rounded bottom. A flex column so the pane shrinks inside it
// (min-h-0) and scrolls itself instead of pushing the page.
const FRAME_CLS   = 'flex flex-1 min-h-0 flex-col bg-bg rounded-b';
/**
 * The console green, handed to LogPane's `textClassName` (it lands on the text of every line). It stays literal: it is the
 * terminal's own ink, not a themed surface.
 */
export const LOG_INK_CLS = 'text-green-400';
// @formatter:on
// violations-suppress-end: tailwind/no-raw-color-class

// The narrow column matches PageContent's own default (xl / max-w-6xl), so turning the toggle off restores exactly the page that
// existed before it. The page itself is set to `full` and delegates the decision here: two places claiming the width is how they
// would drift. BackCrumbRow shares it, so the row and the pane stay aligned.
const NARROW_CLS = 'mx-auto w-full max-w-6xl';
const WIDE_CLS   = 'w-full';

/** The container class of the log page for the width preference (`wide` comes from useWidePane). */
export function widthClass(wide: boolean): string {
  return wide ? WIDE_CLS : NARROW_CLS;
}

export function LogShell({ fill, wide, header, children }: LogShellProps): React.ReactElement {
  return (
    // theme="dark" for the UA chrome: the scrollbar and the run select are browser-painted, and in a light app they would come
    // out white over a near-black pane. surface="none" because the palette supplies the background itself.
    <ThemeScope
      theme="dark"
      surface="none"
      tokens={TERMINAL_TOKENS}
      // The width preference lands on the pane's own container, so the page shell does not have to know about it: job-logs.yaml
      // asks PageContent for `full` and delegates the decision here.
      className={`${fill ? FILL_CLS : CAPPED_CLS} ${widthClass(wide)}`}
    >
      <div data-log-fill={fill ? 'page' : 'capped'} data-wide={String(wide)} className={HEADER_CLS}>{header}</div>
      <div className={FRAME_CLS}>{children}</div>
    </ThemeScope>
  );
}
