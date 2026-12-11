import { describe, expect, it } from 'vitest';
import { filterJobs, overrunOf, type JobWithUptime } from './job-grid-model.js';

const item = (id: string, over: Partial<JobWithUptime['job']> = {}): JobWithUptime => ({
  job: { id, label: id, command: `run ${id}`, type: 'cron', ...over } as JobWithUptime['job'],
  runHistory: [],
});

describe('job-grid-model', () => {
  it('filterJobs: searches label, command and description, case-insensitively', () => {
    const items = [item('alpha'), item('beta', { description: 'Nightly Backup' })];
    expect(filterJobs(items, 'ALP', 'all').map(i => i.job.id)).toEqual(['alpha']);
    expect(filterJobs(items, 'backup', 'all').map(i => i.job.id)).toEqual(['beta']);
    expect(filterJobs(items, 'run beta', 'all').map(i => i.job.id)).toEqual(['beta']);
  });

  it('filterJobs: a spent once job only shows under past-once', () => {
    const spent = item('done', { type: 'once', spent: true });
    expect(filterJobs([spent], '', 'all')).toEqual([]);
    expect(filterJobs([spent], '', 'once')).toEqual([]);
    expect(filterJobs([spent], '', 'past-once')).toEqual([spent]);
  });

  it('overrunOf: null when nothing runs', () => {
    expect(overrunOf([item('a')], Date.now())).toBeNull();
    expect(overrunOf(undefined, Date.now())).toBeNull();
  });
});
