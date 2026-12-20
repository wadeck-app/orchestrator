import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import { JobForm } from './JobForm.js';
import type { Job } from '../types.js';

// The environment-variable and exit-code rows of the Advanced section: rows are added, edited and
// removed by name (role and label), and what is sent follows the rows left.
const EXISTING: Partial<Job> = { id: 'j1', type: 'cron', command: 'node -v', label: 'Original', schedule: '0 9 * * *' };

function renderEdit(initial: Partial<Job>, onSubmit: (data: unknown) => Promise<void>) {
  render(
    <MemoryRouter>
      <JobForm onSubmit={onSubmit} onCancel={() => {}} initial={initial} />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: /Advanced options/ }));
}

describe('JobForm key/value rows', () => {
  it('adds an environment variable row, fills it and sends it', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEdit(EXISTING, onSubmit);

    fireEvent.click(screen.getByRole('button', { name: 'Add variable' }));
    fireEvent.change(screen.getByLabelText('Environment variable key'), { target: { value: 'TOKEN' } });
    fireEvent.change(screen.getByLabelText('Environment variable value'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect((onSubmit.mock.calls[0]![0] as Job).env).toEqual({ TOKEN: 'abc' });
  });

  it('removes a variable by its own named button', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEdit({ ...EXISTING, env: { A: '1', B: '2' } }, onSubmit);

    fireEvent.click(screen.getByRole('button', { name: 'Remove environment variable 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect((onSubmit.mock.calls[0]![0] as Job).env).toEqual({ B: '2' });
  });

  it('adds and removes an exit code row by name', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderEdit({ ...EXISTING, onExitCode: { '2': 'locked' } }, onSubmit);

    fireEvent.click(screen.getByRole('button', { name: 'Add exit code' }));
    expect(screen.getAllByLabelText('Exit code')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Remove exit code 2' }));
    expect(screen.getAllByLabelText('Exit code')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect((onSubmit.mock.calls[0]![0] as Job).onExitCode).toEqual({ '2': 'locked' });
  });

  it('names the two groups', () => {
    renderEdit(EXISTING, vi.fn().mockResolvedValue(undefined));

    expect(screen.getByRole('region', { name: 'Environment variables' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Exit code messages' })).toBeInTheDocument();
  });
});
