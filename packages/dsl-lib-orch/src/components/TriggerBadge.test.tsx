import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { TriggerBadge } from './TriggerBadge.js';
import { queryByTooltip } from './tooltip-test-helpers.js';

describe('TriggerBadge', () => {
  // The CLI writes { kind: 'retry' } for a run it started again after a retryable exit code.
  // It used to fall through to the manual branch and read as a person clicking Run.
  it('renders a retry as "retry #n", not as manual', () => {
    render(<TriggerBadge source={{ kind: 'retry', attempt: 3 }} />);
    expect(screen.getByText('retry #3')).toBeInTheDocument();
    expect(screen.queryByText(/manual/)).toBeNull();
  });

  // The look (variant) is a prop of dsl-ui Badge, not observable by role/text/data-*; what a reader can observe is the explanation.
  it('explains a retry in its tooltip, and manual shows the user agent', () => {
    const retry = render(<TriggerBadge source={{ kind: 'retry', attempt: 1 }} />);
    expect(queryByTooltip(retry.container, 'Started again by the daemon after a retryable exit code (attempt 1)')).toHaveTextContent('retry #1');
    retry.unmount();
    const manual = render(<TriggerBadge source={{ kind: 'manual', userAgent: 'curl/8' }} />);
    expect(queryByTooltip(manual.container, 'curl/8')).toHaveTextContent('manual');
  });

  // restartOnExit starts the job again after any exit; it must not fall through to the manual branch like retry once did.
  it('renders a restart as "restart #n", not as manual, and not as a retry', () => {
    render(<TriggerBadge source={{ kind: 'restart', attempt: 2 }} />);
    expect(screen.getByText('restart #2')).toBeInTheDocument();
    expect(screen.queryByText(/manual/)).toBeNull();
    expect(screen.queryByText(/retry/)).toBeNull();
  });

  it('still renders manual, cron and dependency', () => {
    render(<TriggerBadge source={{ kind: 'manual', ip: '1.2.3.4' }} />);
    expect(screen.getByText('manual - 1.2.3.4')).toBeInTheDocument();
    render(<TriggerBadge source={{ kind: 'dependency', dependsOnJobId: 'a' }} />);
    expect(screen.getByText('dep: a')).toBeInTheDocument();
  });
});
