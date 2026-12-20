import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SourceEmitter } from '@wadeck-app/dsl-renderer';
import { buildUrl, createHttpSourceType, pollMs } from './httpSource.js';

afterEach(() => vi.useRealTimers());

function emitter() {
  const calls: string[] = [];
  const emit: SourceEmitter = {
    loading: () => calls.push('loading'),
    data: v => calls.push(`data:${JSON.stringify(v)}`),
    error: e => calls.push(`error:${(e as Error).message}`),
  };
  return { emit, calls };
}

describe('buildUrl', () => {
  it('fills a path placeholder, encoded', () => {
    expect(buildUrl('/api/jobs/{id}', { id: 'a b/c' })).toBe('/api/jobs/a%20b%2Fc');
  });

  it('appends a param no placeholder uses, and skips an empty one', () => {
    expect(buildUrl('/api/jobs', { status: 'failed', day: '' })).toBe('/api/jobs?status=failed');
    expect(buildUrl('/api/audit?limit=100', { who: 'me' })).toBe('/api/audit?limit=100&who=me');
  });

  it('drops the whole pair of an optional query value that is empty', () => {
    expect(buildUrl('/api/jobs?status={status?}', { status: '' })).toBe('/api/jobs');
    expect(buildUrl('/api/jobs?status={status?}&day={day?}', { status: '', day: '1' })).toBe('/api/jobs?day=1');
    expect(buildUrl('/api/jobs?status={status?}', { status: 'ok' })).toBe('/api/jobs?status=ok');
  });

  it('names a required placeholder with no value', () => {
    expect(() => buildUrl('/api/jobs/{id}', {})).toThrow('{id} has no value');
  });
});

describe('pollMs', () => {
  it('reads seconds and minutes, and refuses anything else loudly', () => {
    expect(pollMs('5s')).toBe(5000);
    expect(pollMs('1m')).toBe(60000);
    expect(pollMs(undefined)).toBeUndefined();
    expect(() => pollMs('soon')).toThrow('not like "5s"');
  });
});

describe('http source type', () => {
  it('loads once and reports loading then data', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: 1 });
    const { emit, calls } = emitter();
    createHttpSourceType(fetcher).subscribe({ url: '/api/jobs/{id}' }, { id: 'a' }, emit);
    await vi.waitFor(() => expect(calls).toEqual(['loading', 'data:{"ok":1}']));
    expect(fetcher).toHaveBeenCalledWith('/api/jobs/a');
  });

  it('reports a failed load as an error', async () => {
    const { emit, calls } = emitter();
    createHttpSourceType(vi.fn().mockRejectedValue(new Error('boom'))).subscribe({ url: '/api/x' }, {}, emit);
    await vi.waitFor(() => expect(calls).toContain('error:boom'));
  });

  it('strictParams: a missing value is an error naming it, and nothing is requested', () => {
    const fetcher = vi.fn();
    const { emit, calls } = emitter();
    createHttpSourceType(fetcher).subscribe({ url: '/api/jobs/{id}', strictParams: true }, {}, emit);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('{id} has no value');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('without strictParams a missing value is warned and not requested', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fetcher = vi.fn();
    const { emit, calls } = emitter();
    createHttpSourceType(fetcher).subscribe({ url: '/api/jobs/{id}' }, {}, emit);
    expect(fetcher).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('polls, and cancelling stops the timer and ignores an answer in flight', async () => {
    vi.useFakeTimers();
    let resolve!: (v: unknown) => void;
    const fetcher = vi.fn().mockImplementation(() => new Promise(r => { resolve = r; }));
    const { emit, calls } = emitter();
    const cancel = createHttpSourceType(fetcher).subscribe({ url: '/api/jobs', poll: '5s' }, {}, emit);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    cancel();
    resolve({ late: true });
    await vi.advanceTimersByTimeAsync(20000);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(calls.some(c => c.startsWith('data:'))).toBe(false);
  });

  it('validates the entry: url required, no method, poll format', () => {
    const type = createHttpSourceType(vi.fn());
    expect(type.validate('s', { url: '/api/x', poll: '5s' })).toEqual([]);
    expect(type.validate('s', {}).map(p => p.message)).toEqual([expect.stringContaining('`url` is required')]);
    expect(type.validate('s', { url: 'GET /api/x' }).map(p => p.message)).toEqual([expect.stringContaining('no method')]);
    expect(type.validate('s', { url: '/api/x', poll: 'soon' })[0]?.message).toContain('not like "5s"');
  });
});
