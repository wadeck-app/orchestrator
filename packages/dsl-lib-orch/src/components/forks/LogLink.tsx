import React from 'react';

/**
 * @fork
 * @upstream TextLink
 * @lacks an inline anchor for running text that takes a plain href and a target (an address outside the app, a file opened through the server); ButtonLink takes a route of the app and has no target, Badge href is a chip
 * @considered ButtonLink, Badge, Text, Breadcrumb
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
