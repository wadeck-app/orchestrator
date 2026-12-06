import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { TopRibbon } from './TopRibbon.js';

describe('TopRibbon', () => {
  it('hangs centred from the top edge with rounded bottom corners', () => {
    const { container } = render(<TopRibbon label="Hello" />);
    const cls = container.querySelector('[data-top-ribbon]')!.className;
    for (const c of ['absolute', 'top-0', 'left-1/2', '-translate-x-1/2', 'rounded-b', 'text-xs']) {
      expect(cls.split(' ')).toContain(c);
    }
  });

  it('shows the label, the icon and the native title', () => {
    const { container } = render(<TopRibbon label="Hello" icon={<svg data-testid="i" />} title="Tip" />);
    const ribbon = container.querySelector('[data-top-ribbon]')!;
    expect(ribbon.textContent).toBe('Hello');
    expect(ribbon.querySelector('[data-testid="i"]')).not.toBeNull();
    expect(ribbon.getAttribute('title')).toBe('Tip');
  });

  it('passes the colour classes through and needs no icon', () => {
    const { container } = render(<TopRibbon label="Hello" className="bg-tag-cron-bg text-tag-cron" />);
    const ribbon = container.querySelector('[data-top-ribbon]')!;
    expect(ribbon.className).toContain('bg-tag-cron-bg text-tag-cron');
    expect(ribbon.querySelector('svg')).toBeNull();
  });
});
