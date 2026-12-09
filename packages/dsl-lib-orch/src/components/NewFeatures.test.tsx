import React from 'react';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { TriggerButton } from './TriggerButton.js';
import { EnableToggle } from './EnableToggle.js';
import type { Job } from '../types.js';

const BASE_JOB: Job = {
  id: 'j1', type: 'cron', label: 'Test', command: 'echo hi',
  enabled: true, triggerMode: 'fire-and-forget',
};

afterEach(() => { vi.restoreAllMocks(); });

// Feature: notification bubble on job finish
// When a job finishes, the dashboard must show a transient notification toast.
// This is tested at the TriggerButton level: after trigger resolves, a
// "job-finished" custom event is dispatched so the dashboard can react.

describe('Job finish notification (Feature: bubble on dashboard)', () => {
  it('TriggerButton dispatches "orch:job-triggered" event after success', async () => {
    const events: Event[] = [];
    window.addEventListener('orch:job-triggered', (e) => events.push(e));

    const onTrigger = vi.fn().mockResolvedValue(undefined);
    render(<TriggerButton jobId="j1" onTrigger={onTrigger} feedbackDurationMs={50} />);

    await userEvent.click(screen.getByRole('button'));

    // Must dispatch orch:job-triggered with jobId detail
    expect(events).toHaveLength(1);
    expect((events[0] as CustomEvent).detail).toMatchObject({ jobId: 'j1', success: true });

    window.removeEventListener('orch:job-triggered', (e) => events.push(e));
  });

  it('TriggerButton dispatches "orch:job-triggered" with success:false on failure', async () => {
    const events: Event[] = [];
    window.addEventListener('orch:job-triggered', (e) => events.push(e));

    const onTrigger = vi.fn().mockRejectedValue(new Error('fail'));
    render(<TriggerButton jobId="j1" onTrigger={onTrigger} feedbackDurationMs={50} />);

    await userEvent.click(screen.getByRole('button'));

    expect(events).toHaveLength(1);
    expect((events[0] as CustomEvent).detail).toMatchObject({ jobId: 'j1', success: false });

    window.removeEventListener('orch:job-triggered', (e) => events.push(e));
  });
});

// Feature: "Run now" animation correctness
// The loading state must use Loader2 (spin animation) for the exact duration,
// with no flickering - it must persist until the trigger promise resolves.

describe('Run now button animation (Feature: no flash)', () => {
  it('loading state persists until trigger promise resolves - no premature idle', async () => {
    let resolve!: () => void;
    const onTrigger = vi.fn(() => new Promise<void>((r) => { resolve = r; }));
    render(<TriggerButton jobId="j1" onTrigger={onTrigger} feedbackDurationMs={50} />);

    const user = userEvent.setup({ delay: null });
    void user.click(screen.getByRole('button'));
    await act(async () => { await Promise.resolve(); });

    // During loading the button is busy and disabled (no second click possible). dsl-ui draws its wait effect (a sweep by
    // default, no spinner, the button keeps its size) only after a short delay, so the effect is not asserted: the
    // busy state is what a user and assistive technology get from the first frame.
    const button = screen.getByRole('button');
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');

    // Must NOT show "Run now" text while loading
    expect(screen.queryByText('Run now')).toBeNull();

    // Still busy well after the feedback duration: nothing resets it before the trigger promise resolves.
    await act(async () => { await new Promise(r => setTimeout(r, 200)); });
    expect(screen.getByRole('button')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('Run now')).toBeNull();

    resolve();
    await waitFor(() => { expect(screen.getByRole('button')).not.toHaveAttribute('aria-busy', 'true'); });
  });
});

// Feature: EnableToggle design on logs page
// The toggle must render a properly visible control - it was reported as
// "degueulasse" (ugly) because the peer-checked classes weren't visible.
// dsl-ui's Switch is no longer a w-9 h-5 track: it draws one state icon (ToggleRight / ToggleLeft) in a 24px button.
// What stays testable is that the control is drawn at all: a switch with a state icon, not an empty button.

describe('EnableToggle design (Feature: correct visual on logs page)', () => {
  it('toggle draws a switch with a visible state icon', () => {
    render(
      <MemoryRouter>
        <EnableToggle job={BASE_JOB} onToggle={vi.fn()} />
      </MemoryRouter>
    );
    expect(screen.getByRole('switch').querySelector('svg')).not.toBeNull();
  });

  // These two used to assert the hand-rolled mechanism: a peer-modifier track colour and an
  // after-pseudo-element thumb. The toggle is dsl-ui's Radix Switch now, so neither class
  // exists - and neither was ever the thing worth protecting. What matters is that the
  // control reports its state and can be operated.
  it('toggle reports the enabled state to assistive technology', () => {
    render(
      <MemoryRouter>
        <EnableToggle job={BASE_JOB} onToggle={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByRole('switch')).toBeChecked();
  });

  it('toggle reports the disabled state', () => {
    render(
      <MemoryRouter>
        <EnableToggle job={{ ...BASE_JOB, enabled: false }} onToggle={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByRole('switch')).not.toBeChecked();
  });
});
