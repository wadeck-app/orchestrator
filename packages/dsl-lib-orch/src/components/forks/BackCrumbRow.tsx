import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BACK_ROW_CLS, BACK_LINK_CLS } from '@wadeck-app/dsl-ui';
import { NARROW_CLASS, WIDE_CLASS } from '../log-pane-width.js';

/**
 * @fork
 * @upstream BackCrumbRow
 * @lacks one sticky row holding the back link and the crumbs after it; BackLink is a row of its own, with a bottom margin
 * @considered BackLink, Breadcrumb, PageHeader, Text
 */
export interface BackCrumbRowProps {
  /** App path the back link goes to. */
  to: string;
  /** The crumbs after the back link, in order; the first is the current page's name, the others are muted. */
  crumbs: string[];
  /** Runs the row at the whole viewport width instead of the reading column (it follows the pane below it). */
  wide: boolean;
  /** Test hook of the inner row. */
  'data-testid'?: string;
}

// The width goes on a wrapper, not on the row: BACK_ROW_CLS carries `-mx-4` to bleed into the page padding,
// and `mx-auto` on the same element would be two rules fighting over margin-x. The wrapper and the link reuse
// BackLink's classes rather than restating them: hand-rolled padding put this arrow 9px above every other
// page's, measured in the browser.
// @formatter:off
const NAME_CLS  = 'font-medium text-content truncate';
const OTHER_CLS = 'text-muted';
// @formatter:on

export function BackCrumbRow({ to, crumbs, wide, 'data-testid': testId }: BackCrumbRowProps): React.ReactElement {
  return (
    <div data-wide={String(wide)} className={wide ? WIDE_CLASS : NARROW_CLASS}>
      <div className={BACK_ROW_CLS}>
        <div className="flex items-center gap-3 text-sm" data-testid={testId}>
          {/* The label is visible text rather than an aria-label: it names the destination for everyone and
              widens the hit area beyond a 14px glyph. "Back" is BackLink's wording; the two must not drift. */}
          <Link to={to} className={`${BACK_LINK_CLS} shrink-0`}>
            <ArrowLeft size={14} aria-hidden="true" />
            Back
          </Link>
          {crumbs.map((c, i) => <span key={i} className={i === 0 ? NAME_CLS : OTHER_CLS}>{c}</span>)}
        </div>
      </div>
    </div>
  );
}
