import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DimmableRow } from './DimmableRow.js';
import { tooltipOf } from '../tooltip-test-helpers.js';

// A fork is where the classes live: its own test is the one that may read them.
describe('DimmableRow', () => {
  it('is inline and not faded by default', () => {
    const { container } = render(<DimmableRow data-x="1">a</DimmableRow>);
    const row = container.querySelector('[data-x="1"]')!;
    expect(row.className).toContain('inline-flex');
    expect(row.className).not.toContain('opacity-');
    expect(row).not.toHaveAttribute('data-dimmed');
    expect(row).not.toHaveAttribute('data-fill');
  });

  it('fades the whole row when dimmed', () => {
    const { container } = render(<DimmableRow data-x="1" dimmed>a</DimmableRow>);
    const row = container.querySelector('[data-x="1"]')!;
    expect(row.className).toContain('opacity-60');
    expect(row).toHaveAttribute('data-dimmed', 'true');
  });

  it('takes the width of the parent when it fills, tooltip included', () => {
    const { container } = render(<DimmableRow data-x="1" fill tooltip="why">a</DimmableRow>);
    const row = container.querySelector('[data-x="1"]')!;
    expect(row.className).toContain('w-full');
    expect(row).toHaveAttribute('data-fill', 'true');
    expect(row.parentElement!.className).toContain('w-full');
    expect(tooltipOf(row)).toBe('why');
  });

  it('has no tooltip unless it is given one', () => {
    const { container } = render(<DimmableRow data-x="1">a</DimmableRow>);
    expect(container.querySelector('[role="tooltip"]')).toBeNull();
  });
});
