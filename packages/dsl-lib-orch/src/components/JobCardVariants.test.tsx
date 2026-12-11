import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
  // The ribbon itself (position, shape, height) is dsl-ui's Card; what is the card's own is what it is given.
  const ribbonOf = (container: HTMLElement) => container.querySelector('[data-top-ribbon]')!;

  it('draws the type as a ribbon with the type text, its tooltip and the type colour tokens', () => {
    const { container } = renderCard({ tags: ['db'] });
    const ribbon = ribbonOf(container);
    expect(ribbon).toHaveTextContent('cron');
    expect(tooltipOf(ribbon.querySelector('[aria-describedby]')!)).toBe('Job type: cron');
    const cls = ribbon.className.split(' ');
    for (const c of TYPE_COLORS.cron.split(' ')) {
      expect(cls).toContain(c);
    }
  });

  it('is not inside the title row', () => {
    const { container, getByText } = renderCard({ tags: ['db'] });
    expect(getByText('Job A').closest('[data-title-row]')!.contains(ribbonOf(container))).toBe(false);
  });

  // Lucide draws each icon with a `lucide-<name>` class: the name is what the card asked for.
  it('puts an icon of its own before the type text of each type', () => {
    const expected = { cron: 'clock', startup: 'power', once: 'calendar-clock', manual: 'hand' } as const;
    for (const type of ['cron', 'startup', 'once', 'manual'] as const) {
      const { container, unmount } = renderCard({ type, schedule: undefined });
      const icon = ribbonOf(container).querySelector('svg');
      expect(icon, `${type}: no icon in the ribbon`).not.toBeNull();
      expect(icon!.getAttribute('class')).toContain(`lucide-${expected[type]}`);
      expect(icon).toHaveAttribute('aria-hidden', 'true');
      unmount();
    }
  });

  it('names each job type', () => {
    for (const type of ['cron', 'startup', 'once', 'manual'] as const) {
      const { container, unmount } = renderCard({ type, schedule: undefined });
      expect(ribbonOf(container)).toHaveTextContent(type);
      expect(tooltipOf(ribbonOf(container).querySelector('[aria-describedby]')!)).toBe(`Job type: ${type}`);
      unmount();
    }
  });
});

describe('job card: tags', () => {
  it('stay filled pills in the title row, as before (no separate container)', () => {
    const { container, getByText } = renderCard({ tags: ['db', 'deploy'] });
    const titleRow = getByText('Job A').closest('[data-title-row]')!;
    for (const tag of ['db', 'deploy']) {
      const pill = getByText(tag).closest('[data-job-tag]')!;
      expect(pill).not.toBeNull();
      expect(titleRow.contains(pill)).toBe(true);
      expect(pill.getAttribute('data-tag-hue')).not.toBeNull();
    }
    expect(container.querySelector('[data-job-tags]')).toBeNull();
    expect(container.querySelector('[data-top-ribbon]')!.textContent).not.toContain('db');
  });

  it('a card without tags renders no tag pill and no tags container', () => {
    for (const tags of [undefined, []]) {
      const { container, unmount } = renderCard({ tags });
      expect(container.querySelector('[data-job-tags]')).toBeNull();
      expect(container.querySelectorAll('[data-job-tag]')).toHaveLength(0);
      expect(container.querySelector('[data-title-row]')!.children).toHaveLength(1);
      unmount();
    }
  });
});

describe('job card: header', () => {
  // A wrapping group pushes the checkbox onto its own line above a long title: the title truncates instead.
  it('keeps the checkbox on the title row for a long title', () => {
    const { getByText, getByLabelText } = renderCard({ label: 'GitHub MCP server (http, shared)', tags: ['db'] }, { onSelect: vi.fn() });
    const row = getByText('GitHub MCP server (http, shared)').closest('[data-title-row]')!;
    expect(row.contains(getByLabelText('Select GitHub MCP server (http, shared)'))).toBe(true);
  });

  it('keeps the selection checkbox and the toggle', () => {
    renderCard({ tags: ['db'] }, { selected: true, onSelect: vi.fn() });
    expect(screen.getByRole('checkbox', { name: 'Select Job A' })).toBeChecked();
    expect(screen.getByRole('switch')).toBeInTheDocument();
  });

  it('reports the selection to onSelect, without a click event to stop', async () => {
    const onSelect = vi.fn();
    renderCard({}, { onSelect });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Job A' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('no longer takes a variant', () => {
    // @ts-expect-error the A/B experiment is over: there is no `variant` prop
    const props: React.ComponentProps<typeof JobCard> = { ...{ job: BASE, runHistory: [], onTrigger: vi.fn(), onToggle: vi.fn() }, variant: 'ribbon' };
    expect(props).toBeDefined();
    const { container } = renderCard({}, props);
    expect(container.querySelector('[data-job-card-variant]')).toBeNull();
  });
});

// The body of the card navigates; a control inside it does only its own job.
describe('job card: click', () => {
  it('navigates on a click on the body, and is a button named after the job', async () => {
    const onClick = vi.fn();
    renderCard({}, { onClick });
    expect(screen.getByRole('button', { name: 'Open Job A' })).toBeInTheDocument();
    await userEvent.click(screen.getByText('Job A'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('does not navigate when the toggle, the checkbox, Logs or Run now is used', async () => {
    const onClick = vi.fn();
    renderCard({}, { onClick, onSelect: vi.fn() });
    await userEvent.click(screen.getByRole('switch'));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select Job A' }));
    await userEvent.click(screen.getByRole('link', { name: 'Logs' }));
    await userEvent.click(screen.getByRole('button', { name: 'Run now' }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('is not a button when it has no click handler', () => {
    renderCard();
    expect(screen.queryByRole('button', { name: 'Open Job A' })).toBeNull();
  });
});
