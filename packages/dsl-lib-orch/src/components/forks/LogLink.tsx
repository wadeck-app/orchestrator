import React from 'react';

/**
 * @fork
 * @upstream TextLink
 * @lacks an anchor whose content is nodes: dsl-ui Link `variant: inherit` + `externalIcon: false` gives the look (colour of the line, underlined), but its `label` is a string, so the search highlight (HighlightMark pieces drawn inside a link) is impossible; it also forces text-sm where a log line keeps the size of its line
 * @considered Link, ButtonLink, Badge, Text, Breadcrumb
 */
export interface LogLinkProps {
  href: string;
  /** `_blank` opens a new tab (an http(s) address); `_self` stays on the page (a local file the server opens). */
  target: '_blank' | '_self';
  children: React.ReactNode;
}

// The link sits inside a terminal line: it keeps the colour of the line and only fades in on hover.
// @formatter:off
const LINK_CLS = 'underline opacity-80 hover:opacity-100';
// @formatter:on

export function LogLink({ href, target, children }: LogLinkProps): React.ReactElement {
  return <a href={href} target={target} rel="noopener noreferrer" className={LINK_CLS}>{children}</a>;
}
