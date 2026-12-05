// Pure matching and ranking of tags for the tag autocompletes. No React, no I/O: every variant ranks through here,
// so "what counts as a match" is decided once.

export type MatchKind = 'exact' | 'prefix' | 'word-prefix' | 'subsequence' | 'typo' | 'all';

export interface RankedTag {
  tag: string;
  kind: MatchKind;
  /** Indices of `tag` to highlight. Empty for a typo match (letters do not line up) and for `all`. */
  matched: number[];
  /** Edit distance, set for `typo` only. */
  distance?: number;
}

export interface RankOptions {
  /** Uses per tag, only to order otherwise equal matches (most used first). */
  counts?: Record<string, number>;
  /** Tags to leave out (already chosen); compared case-insensitively. */
  exclude?: readonly string[];
}

// Best first. 'all' is only returned for an empty query.
const KIND_ORDER: Record<MatchKind, number> = { exact: 0, prefix: 1, 'word-prefix': 2, subsequence: 3, typo: 4, all: 5 };

const MIN_SUBSEQUENCE_LENGTH = 2;

// A one or two letter query would match nearly everything by edit distance.
function maxTypos(queryLength: number): number {
  if (queryLength <= 2) {
    return 0;
  }
  return queryLength <= 4 ? 1 : 2;
}

const isWordChar = (ch: string): boolean => /[a-z0-9]/i.test(ch);

// Each word starts at 0 or right after a separator.
function wordStarts(tag: string): number[] {
  const starts: number[] = [];
  for (let i = 0; i < tag.length; i++) {
    if (isWordChar(tag[i]) && (i === 0 || !isWordChar(tag[i - 1]))) {
      starts.push(i);
    }
  }
  return starts;
}

function range(from: number, length: number): number[] {
  return Array.from({ length }, (_, i) => from + i);
}

// Optimal string alignment distance: insertion, deletion, substitution and adjacent transposition cost 1.
function editDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

// Leftmost in-order positions of `query` in `text`, or null.
function subsequence(query: string, text: string): number[] | null {
  const positions: number[] = [];
  let from = 0;
  for (const ch of query) {
    const at = text.indexOf(ch, from);
    if (at < 0) {
      return null;
    }
    positions.push(at);
    from = at + 1;
  }
  return positions;
}

// Distance from the query to the tag, or to the start of the tag or of one of its words (the user may not have finished typing).
function typoDistance(query: string, lower: string): number | null {
  const limit = maxTypos(query.length);
  if (limit === 0) {
    return null;
  }
  let best = Infinity;
  for (const start of new Set([0, ...wordStarts(lower)])) {
    const word = lower.slice(start);
    best = Math.min(best, editDistance(query, word));
    for (const len of [query.length - 1, query.length, query.length + 1]) {
      if (len > 0 && len <= word.length) {
        best = Math.min(best, editDistance(query, word.slice(0, len)));
      }
    }
  }
  return best <= limit ? best : null;
}

interface Scored extends RankedTag {
  // Lower is better inside one kind.
  inner: number;
}

function classify(query: string, tag: string): Scored | null {
  const lower = tag.toLowerCase();
  if (lower === query) {
    return { tag, kind: 'exact', matched: range(0, tag.length), inner: 0 };
  }
  if (lower.startsWith(query)) {
    return { tag, kind: 'prefix', matched: range(0, query.length), inner: 0 };
  }
  for (const start of wordStarts(lower)) {
    if (start > 0 && lower.startsWith(query, start)) {
      return { tag, kind: 'word-prefix', matched: range(start, query.length), inner: start };
    }
  }
  if (query.length >= MIN_SUBSEQUENCE_LENGTH) {
    const positions = subsequence(query, lower);
    if (positions) {
      // A tighter span first, then an earlier start.
      return { tag, kind: 'subsequence', matched: positions, inner: (positions[positions.length - 1] - positions[0]) * 1000 + positions[0] };
    }
  }
  const distance = typoDistance(query, lower);
  if (distance !== null) {
    return { tag, kind: 'typo', matched: [], distance, inner: distance };
  }
  return null;
}

/** The distinct tags, alphabetical. */
export function uniqueTags(tags: readonly string[]): string[] {
  return [...new Set(tags)].sort((a, b) => a.localeCompare(b));
}

/** Uses per tag: `existing` lists a tag once per job that carries it. */
export function tagCounts(tags: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const tag of tags) {
    counts[tag] = (counts[tag] ?? 0) + 1;
  }
  return counts;
}

/**
 * Existing tags that match `query`, best first: exact, prefix, word-part prefix, subsequence, then 1-2 character typos.
 * Case-insensitive. Only ever returns tags from `tags`: no match gives an empty list, never an invented tag. An empty
 * query lists every tag alphabetically (kind `all`).
 */
export function rankTags(query: string, tags: readonly string[], options: RankOptions = {}): RankedTag[] {
  const q = query.trim().toLowerCase();
  const excluded = new Set((options.exclude ?? []).map(t => t.toLowerCase()));
  const counts = options.counts ?? {};
  const pool = uniqueTags(tags).filter(t => !excluded.has(t.toLowerCase()));
  if (q === '') {
    return pool.map(tag => ({ tag, kind: 'all' as const, matched: [] }));
  }
  const scored: Scored[] = [];
  for (const tag of pool) {
    const s = classify(q, tag);
    if (s) {
      scored.push(s);
    }
  }
  scored.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
    || a.inner - b.inner
    || (counts[b.tag] ?? 0) - (counts[a.tag] ?? 0)
    || a.tag.length - b.tag.length
    || a.tag.localeCompare(b.tag));
  return scored.map(({ inner: _inner, ...rest }) => rest);
}

/**
 * The grey completion to show after the caret: the rest of the best suggestion, only when it is a true prefix match
 * (a word-part, subsequence or typo match cannot be written as "what you typed + a suffix"). Empty otherwise.
 */
export function ghostSuffix(query: string, ranked: readonly RankedTag[]): string {
  const q = query.trim();
  const best = ranked[0];
  if (q === '' || !best || best.kind !== 'prefix') {
    return '';
  }
  return best.tag.slice(q.length);
}
