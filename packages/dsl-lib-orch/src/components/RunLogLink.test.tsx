import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { RunLogLink, runLogPath, runName } from './RunLogLink.js';

describe('RunLogLink', () => {
  it('stamps a run the way RunLogger names its file', () => {
    expect(runName('2026-09-18T10:00:00.123Z')).toBe('2026-09-18T10-00-00');
    expect(runLogPath('j1', '2026-09-18T10:00:00.123Z')).toBe('/jobs/j1/logs?run=2026-09-18T10-00-00');
  });

  it('is a plain link to the run outside a router', () => {
    render(<RunLogLink jobId="j1" startedAt="2026-09-18T10:00:00.000Z">Logs</RunLogLink>);
    expect(screen.getByRole('link', { name: 'Logs' })).toHaveAttribute('href', '/jobs/j1/logs?run=2026-09-18T10-00-00');
  });

  it('is the same link inside a router', () => {
    render(<MemoryRouter><RunLogLink jobId="j1" startedAt="2026-09-18T10:00:00.000Z">Logs</RunLogLink></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Logs' })).toHaveAttribute('href', '/jobs/j1/logs?run=2026-09-18T10-00-00');
  });

  it('draws the icon it is given before the text', () => {
    const { container } = render(<RunLogLink jobId="j1" startedAt="2026-09-18T10:00:00.000Z" icon="file-text">Log</RunLogLink>);
    expect(container.querySelector('a svg')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Log' })).toBeInTheDocument();
  });
});
