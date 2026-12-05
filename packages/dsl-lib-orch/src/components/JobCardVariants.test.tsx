import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import { JobCard } from './JobCard.js';
import { DOT_LABELS_VISIBLE, JOB_CARD_VARIANT_OPTIONS, type JobCardVariant } from './job-card-variants.js';
import type { Job } from '../types.js';

// A job's type and its free tags must never look alike: in every variant but the baseline they live in different containers.
const BASE: Job = { id: 'j1', type: 'cron', label: 'Job A', command: 'node a.js', enabled: true, triggerMode: 'fire-and-forget', schedule: '0 10 * * *' };
const NEW_VARIANTS = (Object.keys(JOB_CARD_VARIANT_OPTIONS) as JobCardVariant[]).filter(v => v !== 'baseline');

function renderCard(variant: JobCardVariant, job: Partial<Job> = {}) {
  return render(
    <MemoryRouter>
      <JobCard job={{ ...BASE, ...job }} runHistory={[]} variant={variant} onTrigger={vi.fn()} onToggle={vi.fn()} />
    </MemoryRouter>,
  );
}

describe('job card variants: type vs tags', () => {
  it('declares the baseline and five variants', () => {
    expect(NEW_VARIANTS).toHaveLength(5);
  });

  it('baseline is the default and keeps type and tags as pills in the header row', () => {
    const { container } = render(
      <MemoryRouter><JobCard job={{ ...BASE, tags: ['db'] }} runHistory={[]} onTrigger={vi.fn()} onToggle={vi.fn()} /></MemoryRouter>,
    );
    expect(container.querySelector('[data-job-card-variant="baseline"]')).not.toBeNull();
    expect(container.querySelector('[data-job-tags]')).toBeNull();
    expect(container.textContent).toContain('cron');
    expect(container.textContent).toContain('db');
  });

  describe.each(NEW_VARIANTS)('%s', (variant) => {
    it('shows the type as text, with an icon unless it is the plain pill', () => {
      const { container } = renderCard(variant, { tags: ['db'] });
      const type = container.querySelector('[data-job-type]');
      expect(type).not.toBeNull();
      expect(type!.getAttribute('data-job-type')).toBe('cron');
      expect(type!.textContent).toBe('cron');
      if (variant !== 'dot-labels' && variant !== 'outlined') {
        expect(type!.querySelector('[data-job-type-icon="cron"]')).not.toBeNull();
      }
    });

    it('puts the type and the tags in different containers', () => {
      const { container } = renderCard(variant, { tags: ['db', 'deploy'] });
      const type = container.querySelector('[data-job-type]')!;
      const tags = container.querySelector('[data-job-tags]')!;
      expect(tags).not.toBeNull();
      expect(tags.contains(type)).toBe(false);
      expect(type.contains(tags)).toBe(false);
      expect(tags.textContent).toContain('db');
      expect(tags.textContent).toContain('deploy');
      expect(tags.textContent).not.toContain('cron');
    });

    it('renders no tags container for a card without tags', () => {
      expect(renderCard(variant, { tags: undefined }).container.querySelector('[data-job-tags]')).toBeNull();
      expect(renderCard(variant, { tags: [] }).container.querySelector('[data-job-tags]')).toBeNull();
    });

    // A wrapping header pushes the checkbox onto its own line above a long title: the title truncates instead.
    it('keeps the checkbox on the title row: the header group does not wrap', () => {
      const { getByText } = renderCard(variant, { label: 'GitHub MCP server (http, shared)', tags: ['db'] });
      const group = getByText('GitHub MCP server (http, shared)').parentElement!;
      expect(group.className).toContain('flex-nowrap');
      expect(group.className).not.toContain('flex-wrap');
    });

    it('keeps the selection checkbox and the toggle', () => {
      const { container } = render(
        <MemoryRouter>
          <JobCard job={{ ...BASE, tags: ['db'] }} runHistory={[]} variant={variant} selected onSelect={vi.fn()} onTrigger={vi.fn()} onToggle={vi.fn()} />
        </MemoryRouter>,
      );
      expect(container.querySelector('input[type="checkbox"], [role="checkbox"]')).not.toBeNull();
      expect(container.querySelector('[role="switch"], button[aria-pressed], input[type="checkbox"]')).not.toBeNull();
    });
  });

  it('dot-labels collapses beyond the limit into a +k counter whose title lists every tag', () => {
    const tags = ['a', 'b', 'c', 'd', 'e'];
    const { container } = renderCard('dot-labels', { tags });
    const row = container.querySelector('[data-job-tags]')!;
    expect(row.textContent).toContain('a');
    expect(row.textContent).toContain(String(tags[DOT_LABELS_VISIBLE - 1]));
    expect(row.textContent).not.toContain('d');
    const more = row.querySelector('[data-job-tags-more]')!;
    expect(more.textContent).toBe(`+${tags.length - DOT_LABELS_VISIBLE}`);
    expect(more.getAttribute('title')).toBe(tags.join(', '));
  });

  it('dot-labels shows no counter when every tag fits', () => {
    const { container } = renderCard('dot-labels', { tags: ['a', 'b'] });
    expect(container.querySelector('[data-job-tags-more]')).toBeNull();
  });

  it('ribbon renders the tags as one #hashtag line with the full list as title', () => {
    const { container } = renderCard('ribbon', { tags: ['db', 'deploy'] });
    const row = container.querySelector('[data-job-tags]')!;
    expect(row.textContent).toBe('#db #deploy');
    expect(row.getAttribute('title')).toBe('#db #deploy');
    expect(row.className).toContain('truncate');
  });

  it('stripe colours the card edge by type and also says the type in text and icon', () => {
    const { container } = renderCard('stripe', { type: 'startup', schedule: undefined });
    expect(container.querySelector('[data-job-card-variant="stripe"]')!.className).toContain('border-l-tag-startup');
    const type = container.querySelector('[data-job-type]')!;
    expect(type.textContent).toBe('startup');
    expect(type.querySelector('[data-job-type-icon="startup"]')).not.toBeNull();
  });

  it('outlined puts the type beside the toggle, not in the title group', () => {
    const { container } = renderCard('outlined', { tags: ['db'] });
    const type = container.querySelector('[data-job-type]')!;
    expect(type.className).toContain('border');
    expect(type.className).not.toMatch(/bg-tag-cron-bg/);
  });

  it('shows a distinct icon per job type', () => {
    const icons = (['cron', 'startup', 'once', 'manual'] as const).map(type => {
      const { container } = renderCard('meta-line', { type, schedule: undefined });
      return container.querySelector('[data-job-type-icon]')!.innerHTML;
    });
    expect(new Set(icons).size).toBe(4);
  });
});
