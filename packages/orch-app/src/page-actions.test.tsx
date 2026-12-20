/**
 * The pages' actions run for real: the real page runner, the SDK's action types, the page YAML as shipped. A stub fetcher records
 * what each action sends, a router shows where it ended. The wiring test only reads the YAML; this is what proves the form
 * save, cancel and the other clicks reach the host.
 */
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastProvider } from '@wadeck-app/dsl-ui';
import { GenericPageRunner } from '@wadeck-app/dsl-renderer';
import type { Fetcher } from '@wadeck-app/dsl-renderer';
import { createActionTypes, createHttpSourceType } from '@wadeck-app/app-core-sdk/host-types';
import { describe, expect, it, vi } from 'vitest';
import { appRegistry } from './registry.js';
import { ToastNotifier } from './ToastNotifier.js';

const pageText = (name: string): string => fs.readFileSync(path.resolve(__dirname, 'dsl/pages', name), 'utf8');

const JOB = {
  id: 'health-check', label: 'Health check', type: 'cron', command: 'node check.js', schedule: '0 * * * *', enabled: true,
};

function Where(): React.ReactElement {
  return <output data-testid="where">{useLocation().pathname}</output>;
}

function Runner({ yamlText, fetcher }: { yamlText: string; fetcher: Fetcher }): React.ReactElement {
  const navigate = useNavigate();
  const types = React.useMemo(
    () => createActionTypes(fetcher, { navigate: (to, options) => { void navigate(to, options); } }),
    [fetcher, navigate],
  );
  const sourceTypes = React.useMemo(() => ({ http: createHttpSourceType(fetcher) }), [fetcher]);
  return <GenericPageRunner yamlText={yamlText} registry={appRegistry} fetcher={fetcher} sourceTypes={sourceTypes} actionTypes={types} />;
}

function renderPage(file: string, entry: string, routePath: string, fetcher: Fetcher) {
  return render(
    <ToastProvider><ToastNotifier>
      <MemoryRouter initialEntries={[entry]}>
        <Where />
        <Routes>
          <Route path={routePath} element={<Runner yamlText={pageText(file)} fetcher={fetcher} />} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>
    </ToastNotifier></ToastProvider>,
  );
}

function stubFetcher(answers: Record<string, unknown> = {}): { fetcher: Fetcher; calls: { url: string; body: unknown }[] } {
  const calls: { url: string; body: unknown }[] = [];
  const fetcher: Fetcher = async (url, _params, body) => {
    calls.push({ url, body });
    if (url in answers) {
      return answers[url];
    }
    if (url === 'GET /api/jobs/health-check' || url === '/api/jobs/health-check') {
      return { job: JOB, runHistory: [] };
    }
    return undefined;
  };
  return { fetcher, calls };
}

describe('orch-app page actions', () => {
  it('the new job form posts the form and moves to the list on success', async () => {
    const { fetcher, calls } = stubFetcher();
    const user = userEvent.setup();
    renderPage('job-form-new.yaml', '/jobs/new', '/jobs/new', fetcher);

    await user.type(await screen.findByLabelText(/^Id/), 'zz');
    await user.type(screen.getByLabelText(/^Label/), 'ZZ job');
    await user.type(screen.getByLabelText(/^Command/), 'echo zz');
    await user.type(screen.getByLabelText(/^Schedule/), '0 0 1 1 *');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(calls.some(c => c.url === 'POST /api/jobs')).toBe(true));
    const post = calls.find(c => c.url === 'POST /api/jobs')!;
    expect(post.body).toMatchObject({ id: 'zz', label: 'ZZ job', command: 'echo zz' });
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/'));
    expect(screen.getByTestId('where').textContent).toBe('/');
  });

  it('a failed save stays on the form and says why', async () => {
    const calls: string[] = [];
    const fetcher: Fetcher = async (url) => {
      calls.push(url);
      throw Object.assign(new Error('Job id already exists'), { status: 409 });
    };
    const user = userEvent.setup();
    renderPage('job-form-new.yaml', '/jobs/new', '/jobs/new', fetcher);

    await user.type(await screen.findByLabelText(/^Id/), 'zz');
    await user.type(screen.getByLabelText(/^Label/), 'ZZ job');
    await user.type(screen.getByLabelText(/^Command/), 'echo zz');
    await user.type(screen.getByLabelText(/^Schedule/), '0 0 1 1 *');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    // Once: the form says it next to the fields, and the host adds no second notice.
    await screen.findByText(/Job id already exists/);
    expect(screen.getAllByText(/Job id already exists/)).toHaveLength(1);
    expect(screen.getByTestId('where')).toHaveTextContent('/jobs/new');
  });

  it('Cancel on the new job form goes back to the list', async () => {
    const user = userEvent.setup();
    renderPage('job-form-new.yaml', '/jobs/new', '/jobs/new', stubFetcher().fetcher);

    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/'));
  });

  it('Cancel on the edit form goes back to that job, with its id filled', async () => {
    const user = userEvent.setup();
    renderPage('job-form-edit.yaml', '/jobs/health-check/edit', '/jobs/:id/edit', stubFetcher({ '/api/jobs/health-check': JOB }).fetcher);

    await user.click(await screen.findByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/jobs/health-check'));
  });

  it('the job page Edit button opens the edit form of that job', async () => {
    const user = userEvent.setup();
    renderPage('job-detail.yaml', '/jobs/health-check', '/jobs/:id', stubFetcher({ '/api/jobs/health-check': { job: JOB, runHistory: [] } }).fetcher);

    await user.click(await screen.findByRole('button', { name: 'Edit' }));

    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/jobs/health-check/edit'));
  });
});
