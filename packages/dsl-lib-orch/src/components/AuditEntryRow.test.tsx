import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { AuditEntryRow } from './AuditEntryRow.js';

const ENTRY = {
  ts: new Date().toISOString(),
  event: 'job.edited',
  label: 'WhatsApp scraper FROM UI',
  changes: 'label,type,command',
};

// The row used to pin its hover surface by class names (px-2, -mx-2, hover:bg-muted-bg). It is now a
// composition of dsl-ui components with no class of its own, so what is pinned is what the reader sees.
describe('AuditEntryRow content', () => {
  it('shows the event name as text', () => {
    render(<AuditEntryRow entry={ENTRY} />);
    expect(screen.getByText('job.edited')).toBeInTheDocument();
  });

  it('shows the job label in the details', () => {
    render(<AuditEntryRow entry={ENTRY} />);
    expect(screen.getByText(/WhatsApp scraper FROM UI/)).toBeInTheDocument();
  });

  it('draws the icon of the event', () => {
    const { container } = render(<AuditEntryRow entry={ENTRY} />);
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('says how long ago it happened', () => {
    render(<AuditEntryRow entry={ENTRY} />);
    expect(screen.getByText(/ ago$/)).toBeInTheDocument();
  });
});

describe('AuditEntryRow details', () => {
  function details(entry: Record<string, unknown>): string {
    const { container } = render(<AuditEntryRow entry={{ ts: new Date().toISOString(), event: 'job.completed', ...entry }} />);
    return container.textContent ?? '';
  }

  // audit-wiring writes durationMs, never startedAt/finishedAt: the duration used to be missing.
  it('shows the duration the daemon writes (durationMs) as readable text', () => {
    const text = details({ label: 'scrape', exitCode: 0, durationMs: 1500 });
    expect(text).toContain('1.5s');
    expect(text).not.toContain('durationMs=');
  });

  it('formats a long durationMs in minutes', () => {
    expect(details({ exitCode: 0, durationMs: 125_000 })).toContain('2m 5s');
  });

  it('still derives the duration from startedAt/finishedAt when only those are present', () => {
    const text = details({ exitCode: 0, startedAt: '2026-01-01T00:00:00Z', finishedAt: '2026-01-01T00:00:02Z' });
    expect(text).toContain('2.0s');
  });

  it('shows the trigger and the reason as words, not key=value', () => {
    const text = details({ event: 'job.skipped', exitCode: 2, trigger: 'cron', reason: 'concurrency' });
    expect(text).toContain('cron');
    expect(text).toContain('concurrency');
    expect(text).not.toContain('trigger=');
    expect(text).not.toContain('reason=');
  });

  it('shows the ip as "from <ip>" for any event that carries one', () => {
    const text = details({ event: 'job.killed_manual', ip: '10.0.0.2' });
    expect(text).toContain('from 10.0.0.2');
    expect(text).not.toContain('ip=');
  });

  it('shows a zero durationMs on a skip without noise', () => {
    expect(details({ event: 'job.skipped', durationMs: 0, reason: 'liveness' })).not.toContain('durationMs=');
  });
});

describe('AuditEntryRow - how a run ended', () => {
  function text(entry: Record<string, unknown>): string {
    const { container } = render(<AuditEntryRow entry={{ ts: new Date().toISOString(), event: 'job.completed', ...entry }} />);
    return container.textContent ?? '';
  }

  it('shows the end reason', () => {
    expect(text({ exitCode: 1, reason: 'timeout' })).toContain('timeout');
  });

  it('tags an end the daemon learned late, as a word and not late=true', () => {
    const t = text({ exitCode: 0, late: true });
    expect(t).toContain('late');
    expect(t).not.toContain('late=');
  });

  it('has no late tag otherwise', () => {
    expect(text({ exitCode: 0 })).not.toContain('late');
  });
});
