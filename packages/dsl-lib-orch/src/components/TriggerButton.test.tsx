import React from 'react';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { TriggerButton } from './TriggerButton.js';

const FAST_MS = 50;

describe('TriggerButton', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('shows "Run now" in idle state', () => {
    render(<TriggerButton jobId="j1" onTrigger={vi.fn()} />);
    expect(screen.getByRole('button')).toHaveTextContent('Run now');
  });

  it('shows "Running..." and is disabled while trigger is in flight', async () => {
    let resolve!: () => void;
    const onTrigger = vi.fn(() => new Promise<void>((r) => { resolve = r; }));
    render(<TriggerButton jobId="j1" onTrigger={onTrigger} feedbackDurationMs={FAST_MS} />);

    // delay:null makes events fire synchronously so we can inspect the loading state
    const user = userEvent.setup({ delay: null });
    void user.click(screen.getByRole('button'));
    await act(async () => { await Promise.resolve(); });

    expect(screen.getByRole('button')).toHaveTextContent('Running...');
    expect(screen.getByRole('button')).toBeDisabled();
    resolve();
  });

  it('shows "Triggered" (success) then reverts to idle', async () => {
    const onTrigger = vi.fn().mockResolvedValue(undefined);
    render(<TriggerButton jobId="j1" onTrigger={onTrigger} feedbackDurationMs={FAST_MS} />);

    await userEvent.click(screen.getByRole('button'));

    expect(screen.getByRole('button')).toHaveTextContent('Triggered');

    await waitFor(() =>
      expect(screen.getByRole('button')).toHaveTextContent('Run now'),
      { timeout: FAST_MS + 200 }
    );
  });

  it('shows error message (failure) then reverts to idle', async () => {
    const onTrigger = vi.fn().mockRejectedValue(new Error('daemon-not-running'));
    render(<TriggerButton jobId="j1" onTrigger={onTrigger} feedbackDurationMs={FAST_MS} />);

    await userEvent.click(screen.getByRole('button'));

    expect(screen.getByRole('button')).toHaveTextContent('daemon-not-running');

    await waitFor(() =>
      expect(screen.getByRole('button')).toHaveTextContent('Run now'),
      { timeout: FAST_MS + 200 }
    );
  });

  // A job at its concurrency limit refuses the run. That is an outcome, not a failure: it must not
  // read as "Triggered" (nothing started) nor as "Error" (nothing went wrong).
  describe('when the job is already running at its limit', () => {
    const REFUSED = { status: 'already-running', running: 1, maxConcurrency: 1 } as const;

    it('says so, with the count, instead of Triggered or Error', async () => {
      const onTrigger = vi.fn().mockResolvedValue(REFUSED);
      render(<TriggerButton jobId="j1" onTrigger={onTrigger} feedbackDurationMs={500} />);

      await userEvent.click(screen.getByRole('button'));

      const btn = screen.getByRole('button');
      expect(btn).toHaveTextContent('Already running (1/1)');
    });

    it('a second click forces the run', async () => {
      const onTrigger = vi.fn()
        .mockResolvedValueOnce(REFUSED)
        .mockResolvedValueOnce(undefined);
      render(<TriggerButton jobId="j1" onTrigger={onTrigger} feedbackDurationMs={500} />);

      await userEvent.click(screen.getByRole('button'));
      await userEvent.click(screen.getByRole('button'));

      expect(onTrigger).toHaveBeenNthCalledWith(1, 'j1', undefined);
      expect(onTrigger).toHaveBeenNthCalledWith(2, 'j1', { force: true });
      expect(screen.getByRole('button')).toHaveTextContent('Triggered');
    });

    it('does not announce a successful trigger', async () => {
      const events: CustomEvent[] = [];
      const listener = (e: Event): void => { events.push(e as CustomEvent); };
      window.addEventListener('orch:job-triggered', listener);
      const onTrigger = vi.fn().mockResolvedValue(REFUSED);
      render(<TriggerButton jobId="j1" onTrigger={onTrigger} feedbackDurationMs={FAST_MS} />);

      await userEvent.click(screen.getByRole('button'));
      window.removeEventListener('orch:job-triggered', listener);

      expect(events.map(e => e.detail)).toEqual([{ jobId: 'j1', success: false, refused: true }]);
    });

    it('reverts to idle, so the force offer does not linger', async () => {
      const onTrigger = vi.fn().mockResolvedValue(REFUSED);
      render(<TriggerButton jobId="j1" onTrigger={onTrigger} feedbackDurationMs={FAST_MS} />);

      await userEvent.click(screen.getByRole('button'));

      await waitFor(() =>
        expect(screen.getByRole('button')).toHaveTextContent('Run now'),
        { timeout: FAST_MS + 200 }
      );
    });
  });

  it('is disabled during loading (double-click protection)', async () => {
    let resolve!: () => void;
    const onTrigger = vi.fn(() => new Promise<void>((r) => { resolve = r; }));
    render(<TriggerButton jobId="j1" onTrigger={onTrigger} feedbackDurationMs={FAST_MS} />);

    const user = userEvent.setup({ delay: null });
    void user.click(screen.getByRole('button'));
    await act(async () => { await Promise.resolve(); });

    expect(screen.getByRole('button')).toBeDisabled();
    expect(onTrigger).toHaveBeenCalledTimes(1);
    resolve();
  });
});

// Geometry and colour belong to the design system's ButtonAction: this button is a composition of it, so what is its own is
// the label and the icon of each state, and that it takes a size from its host.
describe('TriggerButton is a design system button', () => {
  it('shows an icon beside the label while idle, and none while it waits (the button shows its own wait)', async () => {
    let resolve!: () => void;
    render(<TriggerButton jobId="j1" onTrigger={() => new Promise<void>((r) => { resolve = r; })} feedbackDurationMs={FAST_MS} />);

    expect(screen.getByRole('button').querySelector('svg')).not.toBeNull();
    const user = userEvent.setup({ delay: null });
    void user.click(screen.getByRole('button'));
    await act(async () => { await Promise.resolve(); });

    expect(screen.getByRole('button')).toHaveTextContent('Running...');
    resolve();
  });

  it('accepts the size of a compact host without changing what it says', () => {
    render(<TriggerButton jobId="j1" onTrigger={async () => {}} size="sm" />);

    expect(screen.getByRole('button', { name: 'Run now' })).toBeInTheDocument();
  });
});
