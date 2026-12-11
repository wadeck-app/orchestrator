import { describe, expect, it } from 'vitest';
import { countMatchingLines, fmtRunName, followChipOf, logIsLiveOf, segmentNote } from './log-viewer-model.js';

describe('log-viewer-model', () => {
  it('logIsLiveOf: a pinned older run is never live, the tail and the newest pin wait for the status', () => {
    expect(logIsLiveOf('old', 'new', true)).toBe(false);
    expect(logIsLiveOf('', 'new', null)).toBeNull();
    expect(logIsLiveOf('new', 'new', true)).toBe(true);
  });

  it('countMatchingLines: null without a query, case-insensitive and escaped otherwise', () => {
    expect(countMatchingLines(['a', 'b'], '')).toBeNull();
    expect(countMatchingLines(['Error x', 'ok', 'a.b'], 'error')).toBe(1);
    expect(countMatchingLines(['a.b', 'axb'], 'a.b')).toBe(1);
  });

  it('followChipOf: green Live while following, grey Ended when nothing arrives, no icon while unknown', () => {
    expect(followChipOf(true, true, '')).toMatchObject({ label: 'Live', color: 'green', icon: 'arrow-down' });
    expect(followChipOf(true, false, '')).toMatchObject({ label: 'Paused', color: 'yellow', icon: 'pause' });
    expect(followChipOf(false, true, '')).toMatchObject({ label: 'Ended', color: undefined, icon: 'circle-off' });
    expect(followChipOf(null, true, '')).toMatchObject({ label: 'Following', color: undefined, icon: undefined });
  });

  it('run names and segment notes', () => {
    expect(fmtRunName('2026-01-02T03-04-05', 0, 3)).toBe('2026-01-02 03:04:05 #3');
    expect(fmtRunName('2026-01-02', 0, 3)).toBe('2026-01-02');
    expect(segmentNote(undefined)).toBe('');
    expect(segmentNote({ name: 'n', file: 'f', sizeBytes: 1, segments: 3, droppedSegments: 2 })).toBe(' - 3 segments (+2 dropped)');
  });
});
