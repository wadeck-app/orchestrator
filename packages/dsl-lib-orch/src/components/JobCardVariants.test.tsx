import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import { JobCard, TYPE_COLORS } from './JobCard.js';
import type { Job } from '../types.js';
import { tooltipOf } from './tooltip-test-helpers.js';

// The card's design: the job type is a ribbon centred on the top edge, the tags stay filled pills in the title row.
const BASE: Job = { id: 'j1', type: 'cron', label: 'Job A', command: 'node a.js', enabled: true, triggerMode: 'fire-and-forget', schedule: '0 10 * * *' };

function renderCard(job: Partial<Job> = {}, extra: Partial<React.ComponentProps<typeof JobCard>> = {}) {
  return render(
    <MemoryRouter>
      <JobCard job={{ ...BASE, ...job }} runHistory={[]} onTrigger={vi.fn()} onToggle={vi.fn()} {...extra} />
    </MemoryRouter>,
  );
}

describe('job card: centred type ribbon', () => {
  // The ribbon itself (position, shape, height) is dsl-ui's TopRibbon; what is the card's own is what it is given.
  const ribbonOf = (container: HTMLElement) => container.querySelector('[data-top-ribbon]')!;

  it('draws the type as a ribbon with the type text, its icon and the type colour tokens', () => {
    const { container } = renderCard({ tags: ['db'] });
    const ribbon = ribbonOf(container);
    expect(ribbon.querySelector('[aria-describedby]')).toHaveTextContent('cron');
    expect(tooltipOf(ribbon.querySelector('[aria-describedby]')!)).toBe('Job type: cron');
    expect(ribbon.querySelector('svg')).not.toBeNull();
    const cls = ribbon.className.split(' ');
    for (const c of TYPE_COLORS.cron.split(' ')) {
      expect(cls).toContain(c);
    }
  });

  it('is not inside the title row, and the card is its positioning context', () => {
    const { container, getByText } = renderCard({ tags: ['db'] });
    const ribbon = ribbonOf(container);
    const titleRow = getByText('Job A').closest('div.flex.items-start')!;
    expect(titleRow.contains(ribbon)).toBe(false);
    expect(ribbon.parentElement!.className.split(' ')).toContain('relative');
  });

  it('shows a distinct icon per job type', () => {
    const icons = (['cron', 'startup', 'once', 'manual'] as const).map(type => {
      const { container } = renderCard({ type, schedule: undefined });
      return ribbonOf(container).querySelector('svg')!.getAttribute('class');
    });
    expect(new Set(icons).size).toBe(4);
  });
});

describe('job card: tags', () => {
  it('stay filled pills in the title row, as before (no separate container)', () => {
    const { container, getByText } = renderCard({ tags: ['db', 'deploy'] });
    const titleRow = getByText('Job A').closest('div.flex.items-start')!;
    for (const tag of ['db', 'deploy']) {
      const pill = getByText(tag);
      expect(titleRow.contains(pill)).toBe(true);
      expect(pill.className).toMatch(/bg-tag-\d-bg/);
      expect(pill.className).toMatch(/text-tag-\d/);
      expect(pill.className).toContain('rounded');
    }
    expect(container.querySelector('[data-job-tags]')).toBeNull();
    expect(container.querySelector('[data-top-ribbon]')!.textContent).not.toContain('db');
  });

  it('a card without tags renders no tag pill and no tags container', () => {
    for (const tags of [undefined, []]) {
      const { container, unmount } = renderCard({ tags });
      const titleRow = container.querySelector('div.flex.items-start')!;
      expect(container.querySelector('[data-job-tags]')).toBeNull();
      expect(titleRow.querySelectorAll('[class*="bg-tag-"]').length).toBe(0);
      unmount();
    }
  });
});

describe('job card: header', () => {
  // A wrapping group pushes the checkbox onto its own line above a long title: the title truncates instead.
  it('keeps the checkbox on the title row for a long title', () => {
    const { getByText } = renderCard({ label: 'GitHub MCP server (http, shared)', tags: ['db'] }, { onSelect: vi.fn() });
    const row = getByText('GitHub MCP server (http, shared)').parentElement!;
    expect(row.className).toContain('flex-nowrap');
    expect(row.querySelector('input[type="checkbox"], [role="checkbox"]')).not.toBeNull();
  });

  it('keeps the selection checkbox and the toggle', () => {
    const { container } = renderCard({ tags: ['db'] }, { selected: true, onSelect: vi.fn() });
    expect(container.querySelector('input[type="checkbox"], [role="checkbox"]')).not.toBeNull();
    expect(container.querySelector('[role="switch"], button[aria-pressed], input[type="checkbox"]')).not.toBeNull();
  });

  it('no longer takes a variant', () => {
    // @ts-expect-error the A/B experiment is over: there is no `variant` prop
    const props: React.ComponentProps<typeof JobCard> = { ...{ job: BASE, runHistory: [], onTrigger: vi.fn(), onToggle: vi.fn() }, variant: 'ribbon' };
    expect(props).toBeDefined();
    const { container } = renderCard({}, props);
    expect(container.querySelector('[data-job-card-variant]')).toBeNull();
  });
});
