import React from 'react';
import { BACK_ROW_CLS, BackLink, HorizontalStack, Text } from '@wadeck-app/dsl-ui';
import { widthClass } from './LogShell.js';

/**
 * @fork
 * @upstream BackCrumbRow
 * @lacks one sticky row on the page background (`bg-bg`, bleeding into the page padding) holding the back link and the crumbs after it; BackLink `inline` is the link alone and the stacks' `sticky` has no background and no bleed, so the content scrolls visibly behind it
 * @considered BackLink, HorizontalStack, VerticalStack, Breadcrumb, PageHeader, Text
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
// and `mx-auto` on the same element would be two rules fighting over margin-x. The row reuses dsl-ui's BACK_ROW_CLS
// and its BackLink rather than restating them: hand-rolled padding put this arrow 9px above every other
// page's, measured in the browser.
export function BackCrumbRow({ to, crumbs, wide, 'data-testid': testId }: BackCrumbRowProps): React.ReactElement {
  return (
    <div data-wide={String(wide)} className={widthClass(wide)}>
      <div className={BACK_ROW_CLS}>
        <HorizontalStack data-testid={testId}>
          <BackLink to={to} inline />
          {crumbs.map((c, i) => (i === 0
            ? <Text key={i} size="sm" weight="medium" truncate text={c} />
            : <Text key={i} size="sm" tone="muted" text={c} />))}
        </HorizontalStack>
      </div>
    </div>
  );
}
