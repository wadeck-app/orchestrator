import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureOrchUi, resetOrchUiConfig } from '../runtime-config.js';

// The shell's alert store is app-core's; here it is a spy, so the test reads what the overlay asks of it.
const pushAlert = vi.fn();
const dismissAlert = vi.fn();
vi.mock('@wadeck-app/app-core-sdk/alerts', () => ({
  pushAlert: (spec: unknown) => pushAlert(spec),
  dismissAlert: (id: string) => dismissAlert(id),
}));

import { FailureOverlay } from './FailureOverlay.js';

/*
 * The failed runs as alerts of the shell, with the polling and the acknowledging built in, so an app-core module can
 * mount it once and have them on every page. It draws nothing itself.
 */
const A = { jobId: 'a', jobLabel: 'Job A', entry: { startedAt: '2026-10-18T09:10:00Z', exitCode: 1, pid: 1 } };
const B = { jobId: 'b', jobLabel: 'Job B', entry: { startedAt: '2026-10-18T09:20:00Z', exitCode: 2, pid: 2 } };

describe('FailureOverlay', () => {
  let posted: string[];
  let answer: unknown[];

  beforeEach(() => {
    posted = [];
    answer = [A, B];
    pushAlert.mockReset();
    dismissAlert.mockReset();
    resetOrchUiConfig();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input).endsWith('/api/failures/ack')) {
        posted.push(String(init?.body));
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify(answer), { status: 200 });
    });
  });
  afterEach(() => { vi.restoreAllMocks(); resetOrchUiConfig(); });

  it('draws nothing itself', async () => {
    const { container } = render(<FailureOverlay />);
    await waitFor(() => { expect(pushAlert).toHaveBeenCalled(); });
    expect(container).toBeEmptyDOMElement();
  });

  it('pushes one danger alert per failed run: job label, exit code, a log link and an Acknowledge button', async () => {
    configureOrchUi({ routeBase: '/modules/orchestrator' });
    render(<FailureOverlay />);
    await waitFor(() => { expect(pushAlert).toHaveBeenCalledTimes(2); });
    const spec = pushAlert.mock.calls[0]![0] as { id: string; tone: string; title: string; message: string; actions: Array<{ label: string; href?: string; onClick?: () => void }> };
    expect(spec.id).toBe('orch-failure:a@2026-10-18T09:10:00Z');
    expect(spec.tone).toBe('danger');
    expect(spec.title).toBe('Job A');
    expect(spec.message).toMatch(/^exit 1 · \d\d:\d\d$/);
    expect(spec.actions.map(a => a.label)).toEqual(['Log', 'Acknowledge']);
    expect(spec.actions[0]!.href).toBe('/modules/orchestrator/jobs/a/logs?run=2026-10-18T09-10-00');
    expect(typeof spec.actions[1]!.onClick).toBe('function');
    expect(spec.actions.every(a => (a.href === undefined) !== (a.onClick === undefined))).toBe(true);
  });

  it('a run without a start time gets no log link', async () => {
    answer = [{ jobId: 'c', jobLabel: 'Job C', entry: { exitCode: 3, pid: 3 } }];
    render(<FailureOverlay />);
    await waitFor(() => { expect(pushAlert).toHaveBeenCalledTimes(1); });
    expect((pushAlert.mock.calls[0]![0] as { actions: Array<{ label: string }> }).actions.map(a => a.label)).toEqual(['Acknowledge']);
  });

  it('Acknowledge acknowledges that job only, and the alert goes at the next answer', async () => {
    render(<FailureOverlay />);
    await waitFor(() => { expect(pushAlert).toHaveBeenCalledTimes(2); });
    const spec = pushAlert.mock.calls[0]![0] as { actions: Array<{ label: string; onClick?: () => void }> };
    spec.actions.find(a => a.label === 'Acknowledge')!.onClick!();
    await waitFor(() => { expect(posted).toEqual([JSON.stringify({ jobId: 'a' })]); });
    await waitFor(() => { expect(dismissAlert).toHaveBeenCalledWith('orch-failure:a@2026-10-18T09:10:00Z'); });
    expect(dismissAlert).not.toHaveBeenCalledWith('orch-failure:b@2026-10-18T09:20:00Z');
  });

  it('never pushes the same run twice (a closed alert would come back)', async () => {
    const { rerender } = render(<FailureOverlay refreshMs={20} />);
    await waitFor(() => { expect(pushAlert).toHaveBeenCalledTimes(2); });
    await new Promise(r => setTimeout(r, 120));
    rerender(<FailureOverlay refreshMs={20} />);
    expect(pushAlert).toHaveBeenCalledTimes(2);
  });

  it('pushes nothing when there is no failure', async () => {
    answer = [];
    render(<FailureOverlay />);
    await waitFor(() => { expect(globalThis.fetch).toHaveBeenCalled(); });
    expect(pushAlert).not.toHaveBeenCalled();
  });

  it('takes its alerts away when it unmounts', async () => {
    const { unmount } = render(<FailureOverlay />);
    await waitFor(() => { expect(pushAlert).toHaveBeenCalledTimes(2); });
    unmount();
    expect(dismissAlert).toHaveBeenCalledWith('orch-failure:a@2026-10-18T09:10:00Z');
    expect(dismissAlert).toHaveBeenCalledWith('orch-failure:b@2026-10-18T09:20:00Z');
  });
});
