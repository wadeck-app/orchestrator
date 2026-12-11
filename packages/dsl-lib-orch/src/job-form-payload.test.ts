import { describe, expect, it } from 'vitest';
import type { Job } from './types.js';
import { initialJobFormValues } from './job-form-model.js';
import { buildJobPayload } from './job-form-payload.js';
import { validateJobForm } from './job-form-validate.js';

const stored = { id: 'a', label: 'A', type: 'manual', command: 'x', triggerMode: 'fire-and-forget', description: 'old', tags: ['t'] } as Partial<Job>;

describe('job form model', () => {
  it('names the emptied stored fields in unset, and only those', () => {
    const values = { ...initialJobFormValues(stored), description: '', tagInput: '' };
    const payload = buildJobPayload(values, stored, false);
    expect(payload.unset?.slice().sort()).toEqual(['description', 'tags']);
    expect(payload.description).toBeUndefined();
  });

  it('sends no unset when creating', () => {
    const values = { ...initialJobFormValues(undefined), jobId: ' j ', label: 'L', command: 'c' };
    const payload = buildJobPayload(values, undefined, true);
    expect(payload.id).toBe('j');
    expect(payload.unset).toBeUndefined();
  });

  it('asks the caller to open the collapsed section holding a refusal', () => {
    const values = { ...initialJobFormValues(stored), livenessStrategy: 'command' as const, livenessTimeout: 'abc' };
    const result = validateJobForm(values, stored, false);
    expect(result.errors.livenessTimeout).toBeDefined();
    expect(result.openAdvanced).toBe(true);
    expect(result.openLimits).toBe(false);
  });
});
