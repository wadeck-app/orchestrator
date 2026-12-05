import { describe, expect, it } from 'vitest';
import { ghostSuffix, rankTags, tagCounts, uniqueTags } from './rank-tags.js';

const names = (query: string, tags: string[]): string[] => rankTags(query, tags).map(r => r.tag);

describe('rankTags', () => {
  it('proposes permanent for perm (prefix)', () => {
    const [first] = rankTags('perm', ['temp', 'permanent']);
    expect(first.tag).toBe('permanent');
    expect(first.kind).toBe('prefix');
    expect(first.matched).toEqual([0, 1, 2, 3]);
  });

  it('is case-insensitive in both directions and keeps the stored spelling', () => {
    expect(names('PERM', ['Permanent'])).toEqual(['Permanent']);
    expect(names('perm', ['PERMANENT'])).toEqual(['PERMANENT']);
  });

  it('finds a word-part prefix: ret -> daily-retry', () => {
    const [first] = rankTags('ret', ['daily-retry', 'temp']);
    expect(first.tag).toBe('daily-retry');
    expect(first.kind).toBe('word-prefix');
    expect(first.matched).toEqual([6, 7, 8]);
  });

  it('finds a subsequence: prmnt -> permanent', () => {
    const [first] = rankTags('prmnt', ['temp', 'permanent']);
    expect(first.tag).toBe('permanent');
    expect(first.kind).toBe('subsequence');
    expect(first.matched).toHaveLength(5);
  });

  it('tolerates a transposition typo: prem -> permanent', () => {
    const [first] = rankTags('prem', ['permanent', 'temp']);
    expect(first.tag).toBe('permanent');
    expect(first.kind).toBe('typo');
    expect(first.distance).toBe(1);
  });

  it('tolerates a substitution and a missing letter', () => {
    expect(names('permenent', ['permanent'])).toEqual(['permanent']);
    expect(names('permanet', ['permanent'])).toEqual(['permanent']);
  });

  it('does not run typo matching on very short queries', () => {
    expect(names('xe', ['temp', 'permanent'])).toEqual([]);
  });

  it('ranks exact > prefix > word-prefix > subsequence > typo', () => {
    const tags = ['p-e-r-m', 'my-perm', 'permanent', 'perm', 'prem'];
    const ranked = rankTags('perm', tags);
    expect(ranked.map(r => [r.tag, r.kind])).toEqual([
      ['perm', 'exact'],
      ['permanent', 'prefix'],
      ['my-perm', 'word-prefix'],
      ['p-e-r-m', 'subsequence'],
      ['prem', 'typo'],
    ]);
  });

  it('returns every tag, alphabetical, for an empty or blank query', () => {
    expect(names('', ['b', 'a', 'c'])).toEqual(['a', 'b', 'c']);
    expect(names('   ', ['b', 'a'])).toEqual(['a', 'b']);
    expect(rankTags('', ['a'])[0].kind).toBe('all');
  });

  it('breaks ties by usage, then length, then alphabet', () => {
    const counts = { 'perm-b': 5, 'perm-a': 1 };
    expect(rankTags('perm', ['perm-a', 'perm-b'], { counts }).map(r => r.tag)).toEqual(['perm-b', 'perm-a']);
    expect(names('te', ['temporary', 'tem', 'temp'])).toEqual(['tem', 'temp', 'temporary']);
    expect(names('te', ['tec', 'teb'])).toEqual(['teb', 'tec']);
  });

  it('never invents a tag: no match gives an empty list', () => {
    expect(names('zzzz', ['permanent', 'temp', 'daily-retry'])).toEqual([]);
    expect(names('perm', [])).toEqual([]);
  });

  it('can exclude tags (already chosen), case-insensitively', () => {
    expect(rankTags('perm', ['permanent', 'perm-2'], { exclude: ['PERMANENT'] }).map(r => r.tag)).toEqual(['perm-2']);
  });

  it('deduplicates repeated existing tags', () => {
    expect(names('perm', ['permanent', 'permanent'])).toEqual(['permanent']);
  });
});

describe('uniqueTags and tagCounts', () => {
  it('counts one use per occurrence and lists each tag once', () => {
    expect(tagCounts(['a', 'b', 'a'])).toEqual({ a: 2, b: 1 });
    expect(uniqueTags(['b', 'a', 'b'])).toEqual(['a', 'b']);
  });
});

describe('ghostSuffix', () => {
  it('gives the rest of the best prefix match', () => {
    expect(ghostSuffix('perm', rankTags('perm', ['permanent']))).toBe('anent');
    expect(ghostSuffix('PERM', rankTags('PERM', ['permanent']))).toBe('anent');
  });

  it('gives nothing for a word-part, subsequence or typo match, an exact match or an empty query', () => {
    expect(ghostSuffix('ret', rankTags('ret', ['daily-retry']))).toBe('');
    expect(ghostSuffix('prem', rankTags('prem', ['permanent']))).toBe('');
    expect(ghostSuffix('temp', rankTags('temp', ['temp']))).toBe('');
    expect(ghostSuffix('', rankTags('', ['temp']))).toBe('');
  });
});
