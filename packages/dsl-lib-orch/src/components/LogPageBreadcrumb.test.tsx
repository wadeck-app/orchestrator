import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import { LogPageBreadcrumb } from './LogPageBreadcrumb.js';

// BackLink writes no attribute for its width, so the width the row asks for is read from the props it receives.
const askedWidths = vi.hoisted(() => [] as unknown[]);
vi.mock('@wadeck-app/dsl-ui', async importOriginal => {
  const real = await importOriginal<typeof import('@wadeck-app/dsl-ui')>();
  return {
    ...real,
    BackLink: (props: { maxWidth?: unknown } & Record<string, unknown>) => {
      askedWidths.push(props.maxWidth);
      return real.BackLink(props as never);
    },
  };
});

// The row BackLink draws: the back link and the crumbs after it (BackLink takes no test id).
const crumbRow = (): HTMLElement => screen.getByRole('link', { name: 'Back' }).parentElement!;

function renderCrumb(props: { jobId: string; jobLabel?: string }) {
  return render(
    <MemoryRouter initialEntries={[`/jobs/${props.jobId}/logs`]}>
      <LogPageBreadcrumb {...props} />
    </MemoryRouter>
  );
}

describe('LogPageBreadcrumb', () => {
  it('puts the job name and the page kind on one compact row', () => {
    renderCrumb({ jobId: 'j1', jobLabel: 'WhatsApp scraper' });

    const row = crumbRow();
    expect(row).toHaveTextContent('WhatsApp scraper');
    expect(row).toHaveTextContent('Logs');
  });

  // The dark pane below already reads as a log, so a page-level heading plus a
  // "Logs" subtitle only cost vertical space.
  it('renders no page-level heading element', () => {
    renderCrumb({ jobId: 'j1', jobLabel: 'WhatsApp scraper' });

    expect(screen.queryByRole('heading')).toBeNull();
  });

  // The name comes from visible text, not an aria-label. It must match
  // the design system's BackLink default, which its own tests pin to "Back".
  it('exposes an accessible back link pointing at the job', () => {
    renderCrumb({ jobId: 'j1', jobLabel: 'WhatsApp scraper' });

    const back = screen.getByRole('link', { name: 'Back' });
    expect(back).toHaveAttribute('href', '/jobs/j1');
  });

  // The arrow used to be icon-only, which left the job name pressed against it and made the
  // arrow read as part of the name rather than as the way out.
  it('labels the arrow with visible text, and keeps the job name out of the link', () => {
    renderCrumb({ jobId: 'j1', jobLabel: 'WhatsApp scraper' });

    const back = screen.getByRole('link', { name: 'Back' });
    expect(back.textContent).toBe('Back');
    expect(back.textContent).not.toContain('WhatsApp scraper');
    // Visible, so it survives a reader that ignores aria-label as well as one that reads it.
    expect(back.getAttribute('aria-label')).toBeNull();
  });

  it('falls back to the job id when the job has no label', () => {
    renderCrumb({ jobId: 'j1' });

    expect(crumbRow()).toHaveTextContent('j1');
  });

  // Colour and spacing separate the crumbs. A middle dot was tried and rejected: punctuation
  // dropped between words to imply structure is decoration, and it has to stay out of the UI.
  it('uses no separator glyph between the crumbs', () => {
    renderCrumb({ jobId: 'j1', jobLabel: 'WhatsApp scraper' });

    const text = crumbRow().textContent ?? '';
    // Codepoints, never literals: several of these are themselves shared/no-em-dash violations, so
    // spelling them out would make this test fail its own project rules. The number also says
    // exactly which character is meant, where the glyphs are easy to confuse on screen.
    const forbidden = [0x00b7, 0x2022, 0x2023, 0x203a, 0x00bb, 0x2014, 0x2013, 0x007c];
    for (const cp of forbidden) {
      const label = `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
      expect(text, `separator ${label} is back in the breadcrumb`)
        .not.toContain(String.fromCharCode(cp));
    }
  });

  // The row follows the pane's width preference by asking BackLink for a PageContent column: `xl` (the narrow column of the pane) or `full`.
  it('follows the stored width preference of the pane', () => {
    localStorage.setItem('orch.logs.widePane', 'false');
    askedWidths.length = 0;
    const { unmount } = renderCrumb({ jobId: 'j1', jobLabel: 'x' });
    expect(askedWidths.at(-1)).toBe('xl');
    unmount();

    localStorage.setItem('orch.logs.widePane', 'true');
    renderCrumb({ jobId: 'j1', jobLabel: 'x' });
    expect(askedWidths.at(-1)).toBe('full');
    localStorage.removeItem('orch.logs.widePane');
  });
});
