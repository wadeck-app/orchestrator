import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AbExperiments } from '@wadeck-app/dsl-ui';
import { TagsField } from './TagsField.js';
import { jobCardParts } from './job-card-variants.js';
import type { Job } from '../types.js';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('TagsField on the reference (baseline) variant', () => {
  it('does not read the job list and shows no "suggestions unavailable" note, whatever the daemon answers', async () => {
    const fetchSpy = vi.fn().mockRejectedValue(new Error('down'));
    vi.stubGlobal('fetch', fetchSpy);
    render(
      <AbExperiments enabled={false}>
        <TagsField value="a, b" onChange={() => {}} />
      </AbExperiments>,
    );
    await Promise.resolve();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/Tag suggestions unavailable/)).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe('jobCardParts with a variant the page made up', () => {
  const job = { id: 'j', type: 'cron', label: 'J', command: 'x', enabled: true, triggerMode: 'fire-and-forget' } as Job;
  const style = { typeColors: { cron: 'c', startup: 's', once: 'o', manual: 'm' }, badgeBase: 'b', tagColor: () => ({ bg: 'bg', text: 'tx' }) };

  it('says which values exist and draws the baseline instead of throwing', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    // @ts-expect-error a DSL page can pass any string
    const parts = jobCardParts('foo', job, style);
    expect(parts.inline).not.toBeNull();
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/variant "foo".*baseline.*meta-line/s));
  });
});
