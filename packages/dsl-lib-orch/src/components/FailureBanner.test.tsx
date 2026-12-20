import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureOrchUi, resetOrchUiConfig } from '../runtime-config.js';
import { FailureBanner } from './FailureBanner.js';

// A failure notice said "09:10, exit 1" and nothing more: finding out why meant opening the job, then its
// logs, then picking the run in a dropdown. The link opens the log of that exact run.
const FAILURES = [
  { jobId: 'a', jobLabel: 'Job A', entry: { startedAt: '2026-10-18T09:10:00.123Z', exitCode: 1, pid: 1 } },
];

afterEach(() => resetOrchUiConfig());

describe('FailureBanner log link', () => {
  function renderBanner(inRouter = true) {
    const banner = <FailureBanner failures={FAILURES} onAcknowledge={vi.fn()} onAcknowledgeAll={vi.fn()} />;
    return render(inRouter ? <MemoryRouter>{banner}</MemoryRouter> : banner);
  }

  it('links to the log of the failing run, named as RunLogger names it', () => {
    renderBanner();
    const link = screen.getByRole('link', { name: /log/i });
    expect(link.getAttribute('href')).toBe('/jobs/a/logs?run=2026-10-18T09-10-00');
  });

  it('carries the module route prefix when hosted inside app-core', () => {
    configureOrchUi({ routeBase: '/modules/orchestrator' });
    renderBanner();
    expect(screen.getByRole('link', { name: /log/i }).getAttribute('href'))
      .toBe('/modules/orchestrator/jobs/a/logs?run=2026-10-18T09-10-00');
  });

  // The overlay widget may be mounted outside any router; a router Link there throws.
  it('still renders a working link when mounted outside a router', () => {
    configureOrchUi({ routeBase: '/modules/orchestrator' });
    renderBanner(false);
    expect(screen.getByRole('link', { name: /log/i }).getAttribute('href'))
      .toBe('/modules/orchestrator/jobs/a/logs?run=2026-10-18T09-10-00');
  });

  it('keeps the exit code and the acknowledge button', () => {
    renderBanner();
    expect(screen.getByText('exit 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeInTheDocument();
  });

  it('does not link a run without a start time, since it cannot be addressed', () => {
    render(
      <MemoryRouter>
        <FailureBanner
          failures={[{ jobId: 'a', entry: { startedAt: '', exitCode: 1, pid: 1 } }]}
          onAcknowledge={vi.fn()} onAcknowledgeAll={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('FailureBanner acknowledging', () => {
  const TWO = [
    ...FAILURES,
    { jobId: 'b', jobLabel: 'Job B', entry: { startedAt: '2026-10-18T09:20:00.000Z', exitCode: 2, pid: 2 } },
  ];

  it('acknowledges one failure by its job id', async () => {
    const onAcknowledge = vi.fn();
    render(<MemoryRouter><FailureBanner failures={TWO} onAcknowledge={onAcknowledge} onAcknowledgeAll={vi.fn()} /></MemoryRouter>);
    await userEvent.setup().click(screen.getAllByRole('button', { name: 'Acknowledge' })[1]);
    expect(onAcknowledge).toHaveBeenCalledWith('b');
  });

  it('offers "Acknowledge all" with the count only when there are several failures', async () => {
    const onAcknowledgeAll = vi.fn();
    const { unmount } = render(<MemoryRouter><FailureBanner failures={TWO} onAcknowledge={vi.fn()} onAcknowledgeAll={onAcknowledgeAll} /></MemoryRouter>);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Acknowledge all (2)' }));
    expect(onAcknowledgeAll).toHaveBeenCalledTimes(1);
    unmount();

    renderOne();
    expect(screen.queryByRole('button', { name: /acknowledge all/i })).toBeNull();
  });

  it('renders nothing when there is no failure', () => {
    const { container } = render(<FailureBanner failures={[]} onAcknowledge={vi.fn()} onAcknowledgeAll={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

function renderOne() {
  return render(<MemoryRouter><FailureBanner failures={FAILURES} onAcknowledge={vi.fn()} onAcknowledgeAll={vi.fn()} /></MemoryRouter>);
}

// The notices float over every module page: a composer's send button sat under "Acknowledge" and could not be clicked.
describe('FailureBanner collapse', () => {
  it('Hide folds the stack to one button that says how many failed, and a click brings the notices back', async () => {
    const user = userEvent.setup();
    renderOne();
    await user.click(screen.getByRole('button', { name: 'Hide' }));
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).toBeNull();
    const pill = screen.getByRole('button', { name: '1 failed' });
    expect(pill.getAttribute('aria-expanded')).toBe('false');
    await user.click(pill);
    expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeTruthy();
  });

  it('the column lets clicks through, only its children take them', () => {
    renderOne();
    const region = screen.getByRole('alert', { name: 'Failed jobs' });
    expect(region.className).toContain('pointer-events-none');
    expect(region.className).toContain('[&>*]:pointer-events-auto');
  });
});
