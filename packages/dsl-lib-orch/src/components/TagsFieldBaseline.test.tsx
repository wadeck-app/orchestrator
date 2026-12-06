import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AbExperiments } from '@wadeck-app/dsl-ui';
import { TagsField } from './TagsField.js';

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
