import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { StatusDotRow, type StatusDot } from './StatusDotRow.js';
import { tooltipOf } from '../tooltip-test-helpers.js';

const DOTS: StatusDot[] = [
  { state: 'ok', kind: 'success' },
  { state: 'failed', kind: 'danger' },
  { state: 'skipped', kind: 'muted' },
  { state: 'empty', kind: 'empty' },
];

describe('StatusDotRow', () => {
  it('draws one dot per entry, in order, each with its state', () => {
    const { container } = render(<StatusDotRow dots={DOTS} />);

    expect([...container.querySelectorAll('[data-run-dot]')].map(d => d.getAttribute('data-run-state'))).toEqual(['ok', 'failed', 'skipped', 'empty']);
  });

  it('draws an active entry as a play icon named after it, not as a dot', () => {
    const { container } = render(<StatusDotRow dots={[{ state: 'running', kind: 'active', label: 'Running' }]} />);

    const icon = container.querySelector('[data-run-state="running"]')!;
    expect(icon.tagName.toLowerCase()).toBe('svg');
    expect(screen.getByLabelText('Running')).toBe(icon);
    // The primary token: amber would read as a warning, and a run in progress is not one.
    expect(icon.getAttribute('class')).toContain('text-primary');
  });

  it('draws a skipped entry muted, never red or green', () => {
    const { container } = render(<StatusDotRow dots={DOTS} />);

    const cls = container.querySelector('[data-run-state="skipped"]')!.getAttribute('class')!;
    expect(cls).toContain('bg-muted');
    expect(cls).not.toContain('red');
    expect(cls).not.toContain('green');
  });

  it('gives the row the tooltip it is given, and none otherwise', () => {
    const { container, rerender } = render(<StatusDotRow dots={DOTS} tooltip="Last runs" />);
    expect(tooltipOf(container.querySelector('[data-run-dot]')!)).toBe('Last runs');

    rerender(<StatusDotRow dots={DOTS} />);
    expect(tooltipOf(container.querySelector('[data-run-dot]')!)).toBeNull();
  });
});
