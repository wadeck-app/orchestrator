import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { AuditEntryIcon } from './AuditEntryIcon.js';

// The tone is the Badge variant the icon is drawn in (written as data-tone); the shape is the lucide glyph dsl-ui draws for the icon name.
function icon(event: string, extra: Record<string, unknown> = {}): { shape: string; tone: string } {
  const entry = { ts: '2026-01-01T00:00:00Z', event, ...extra };
  const { container } = render(<AuditEntryIcon event={event} entry={entry} />);
  const cls = container.querySelector('svg')?.getAttribute('class') ?? '';
  return {
    shape: cls.split(/\s+/).find((c) => c.startsWith('lucide-')) ?? `no-lucide-class(${cls})`,
    tone: container.querySelector('[data-tone]')?.getAttribute('data-tone') ?? 'no-tone',
  };
}

describe('AuditEntryIcon tones', () => {
  it('reads a job.completed with a non-zero exit as a failure', () => {
    expect(icon('job.completed', { exitCode: 3 }).tone).toBe('danger');
  });

  it('reads a job.completed with exit 0 as a success', () => {
    expect(icon('job.completed', { exitCode: 0 }).tone).toBe('success');
  });

  // The daemon audits a skipped run as job.skipped but keeps the child's real exit code (2 for the
  // scrapers' lock): neither the code nor the event may turn it red.
  it('does not read a skipped run as a failure, whatever exit code it kept', () => {
    const skipped = icon('job.skipped', { exitCode: 2, reason: 'skipExitCodes' });
    expect(skipped.tone).not.toBe('danger');
    expect(skipped.tone).not.toBe('no-tone');
  });

  it('does not read a job.completed flagged skipped as a failure', () => {
    expect(icon('job.completed', { exitCode: 2, skipped: true }).tone).not.toBe('danger');
  });

  it('shows a refused trigger as a warning, not as a failure', () => {
    expect(icon('job.trigger_refused').tone).toBe('warning');
  });

  it('shows runs closed after a daemon death as a warning, not as a failure', () => {
    expect(icon('runs.orphaned_closed', { count: 2 }).tone).toBe('warning');
  });
});

describe('AuditEntryIcon job.restarted', () => {
  const fallback = icon('something.unknown').shape;

  it('has a shape of its own, apart from the fallback and from a daemon restart', () => {
    const restarted = icon('job.restarted', { started: true }).shape;
    expect(restarted).not.toBe(fallback);
    expect(restarted).not.toBe(icon('daemon.restart').shape);
  });

  it('is primary when the job was started again', () => {
    expect(icon('job.restarted', { started: true }).tone).toBe('primary');
  });

  // The old instance was ended and nothing replaced it: worth a look, like a refused trigger.
  it('is a warning when the restart ended the job but did not start it again', () => {
    expect(icon('job.restarted', { started: false }).tone).toBe('warning');
  });
});

describe('AuditEntryIcon shapes', () => {
  // Anything unknown falls back to one neutral shape; an event that matters must not share it.
  const fallback = icon('something.unknown').shape;
  const events = ['job.skipped', 'job.trigger_refused', 'runs.orphaned_closed', 'daemon.start', 'daemon.restart'];

  it.each(events)('%s has its own shape, apart from the fallback', (event) => {
    expect(icon(event).shape).not.toBe(fallback);
  });

  it('gives those events shapes distinct from one another', () => {
    const shapes = events.map((e) => icon(e).shape);
    expect(new Set(shapes).size).toBe(events.length);
  });

  // dsl-ui reports an unknown icon name with console.error and draws a stand-in: a name this file picked that the shared list lacks must fail here.
  it.each([...events, 'job.completed', 'job.started', 'job.added', 'job.deleted', 'job.edited', 'job.enabled', 'job.disabled', 'job.killed_manual', 'job.triggered_manual', 'job.restarted', 'something.unknown'])(
    '%s uses an icon name dsl-ui knows',
    (event) => {
      const errors: unknown[][] = [];
      const original = console.error;
      console.error = (...args: unknown[]) => { errors.push(args); };
      try {
        icon(event, { exitCode: 0 });
      } finally {
        console.error = original;
      }
      expect(errors).toEqual([]);
    },
  );
});
