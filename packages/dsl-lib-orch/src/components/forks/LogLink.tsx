import React from 'react';

/**
 * @fork
 * @upstream TextLink
 * @lacks a same-page anchor with an absolute href: dsl-ui Link (569: `children`, `size: inherit`, `variant: inherit`, `externalIcon: false`) covers the look and the search highlight, but a local file goes through `<apiBase>/api/open?...` in the same tab (`target _self`), and Link rejects an absolute URL unless `external` is set, which forces `target _blank` (checked: 4 LogViewer tests fail, "[Link] href ignored: an internal link must be an absolute app path ...")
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
