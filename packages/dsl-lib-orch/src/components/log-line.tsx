import React from 'react';
import { HighlightMark, Link } from '@wadeck-app/dsl-ui';

// Matches file:/// URLs, http(s) URLs, and Windows absolute paths with known extensions.
// The drive letter must not be the end of a word (the tail of "ERROR" is not a drive): nothing alphanumeric before it.
const URL_RE = /(file:\/\/\/[^\s\r\n]+|https?:\/\/[^\s\r\n]+|(?<![A-Za-z0-9])[A-Za-z]:[\\\/][^\s\r\n]+\.(?:html?|json|csv|txt|log))/gi;

function toFileUrl(raw: string): string {
  if (/^http/i.test(raw)) {
    return raw;
  }
  // The scheme is case-insensitive (the regex above is): normalise it so the server sees one spelling.
  if (/^file:\/\/\//i.test(raw)) {
    return 'file:///' + raw.slice('file:///'.length);
  }
  // Convert Windows path: C:\foo\bar.html -> file:///C:/foo/bar.html
  return 'file:///' + raw.replace(/\\/g, '/');
}

function isLocalFile(raw: string): boolean {
  return /^file:\/\/\//i.test(raw) || /^[A-Za-z]:[\\\/]/.test(raw);
}

// Chrome blocks file:// navigation from http:// pages.
// Route local file opens through the dashboard server's /api/open endpoint instead.
function openHref(raw: string, apiBase: string): string {
  if (!isLocalFile(raw)) {
    return raw;
  } // http(s) URLs open directly
  const fileUrl = toFileUrl(raw);
  return `${apiBase}/api/open?path=${encodeURIComponent(fileUrl)}`;
}

/**
 * The text of one line for LogPane's `renderLineText`: links, with the highlight LogPane computed (`ranges`) drawn on top, also
 * inside a link. The active match is drawn in an element carrying `data-active="true"` (what the pane scrolls to); a match that
 * crosses the edge of a link is drawn in two pieces, only the first carries `aria-current`.
 *
 * Why not dsl-ui's `linkifyLine`: it links http(s) only, strips trailing punctuation off the address and rewrites the href through
 * the URL parser, and it has no file:/// or Windows path. This keeps what the page always linked, and routes local files through /api/open.
 */
export function renderLogLine(
  text: string,
  ranges: ReadonlyArray<readonly [number, number]>,
  activeRange: readonly [number, number] | null | undefined,
  apiBase: string,
): React.ReactNode {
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
        <HighlightMark key={key++} active={active} current={current}>{text.slice(start, end)}</HighlightMark>,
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
  // matchAll works on its own copy of the (global) regex: no lastIndex shared between lines.
  for (const m of text.matchAll(URL_RE)) {
    nodes.push(...piece(at, m.index));
    nodes.push(
      // A local file opens in the same tab (sameTab), an address in a new one; the link keeps the colour of the log line.
      <Link key={key++} href={openHref(m[0], apiBase)} label={m[0]} external sameTab={isLocalFile(m[0])} externalIcon={false} size="inherit" variant="inherit">
        {piece(m.index, m.index + m[0].length)}
      </Link>,
    );
    at = m.index + m[0].length;
  }
  nodes.push(...piece(at, text.length));
  return nodes;
}
