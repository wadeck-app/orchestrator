import React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LogShell } from './LogShell.js';

// A fork is where the classes live: its own test is the one that may read them.
describe('LogShell', () => {
  const shell = (props: { fill?: boolean; wide?: boolean }) =>
    render(<LogShell fill={props.fill ?? false} wide={props.wide ?? false} header={<span>head</span>}><p>body</p></LogShell>);

  it('pins a dark theme scope with the terminal palette', () => {
    const { container } = shell({});
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute('data-theme-scope')).toBe('dark');
    expect(root.style.getPropertyValue('--color-bg')).toBe('#111827');
  });

  // LogViewer draws the lines with LogPane `ink: success`: the console green is this token, not a class on the lines.
  it('sets the success tone to the console green', () => {
    const { container } = shell({});
    expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--color-success')).toBe('#4ade80');
  });

  // The cap is a fallback for hosts that give the widget no height: without it h-full resolves to auto, the pane never
  // overflows and follow-tail silently does nothing.
  it('caps its height at 75vh unless it fills', () => {
    const { container } = shell({});
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toMatch(/max-h-\[75vh\]/);
    expect(root.className).toMatch(/min-h-0/);
    expect(container.querySelector('[data-log-fill]')?.getAttribute('data-log-fill')).toBe('capped');
  });

  it('claims the viewport minus the page chrome when it fills, with no 75vh cap', () => {
    const { container } = shell({ fill: true });
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).not.toMatch(/max-h-\[75vh\]/);
    expect(root.className).toMatch(/h-\[calc\(100vh-/);
    expect(root.className).toMatch(/min-h-0/);
    expect(container.querySelector('[data-log-fill]')?.getAttribute('data-log-fill')).toBe('page');
  });

  it('runs at the reading width, or the whole page when wide', () => {
    expect((shell({}).container.firstElementChild as HTMLElement).className).toMatch(/max-w-6xl/);
    const wide = shell({ wide: true });
    expect((wide.container.firstElementChild as HTMLElement).className).not.toMatch(/max-w-6xl/);
  });

  it('draws the header above the body', () => {
    const { container } = shell({});
    expect(container.textContent).toBe('headbody');
  });
});
