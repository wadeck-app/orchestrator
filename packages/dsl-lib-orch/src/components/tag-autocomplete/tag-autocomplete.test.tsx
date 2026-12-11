import React, { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TagsField } from '../TagsField.js';

// permanent is used by two jobs, so it carries a count of 2.
const EXISTING = ['permanent', 'permanent', 'temp', 'daily-retry'];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TagsField (the job form field)', () => {
  function Host({ existing = EXISTING }: { existing?: string[] }): React.ReactElement {
    const [text, setText] = useState('a, b');
    return (
      <>
        <TagsField value={text} onChange={setText} existingTags={existing} />
        <output data-testid="text">{text}</output>
      </>
    );
  }

  it('always renders the combobox with the stored tags as chips', () => {
    render(<Host />);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(screen.queryByLabelText('Tags (comma-separated)')).toBeNull();
    expect(screen.getByText('a')).toBeInTheDocument();
  });

  it('keeps the stored text comma-separated', async () => {
    const user = userEvent.setup();
    render(<Host />);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    await user.type(screen.getByRole('combobox'), 'perm{Enter}');
    expect(screen.getByTestId('text')).toHaveTextContent('a, b, perm');
  });

  it('counts the suggestions in jobs, singular for one', async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole('combobox'));
    expect(screen.getByRole('option', { name: /permanent/ })).toHaveTextContent('2 jobs');
    expect(screen.getByRole('option', { name: /temp/ })).toHaveTextContent('1 job');
    expect(screen.getByRole('option', { name: /temp/ })).not.toHaveTextContent('1 jobs');
  });

  it('an emptied tag list stores an empty text, so the form can clear the tags', async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.type(screen.getByRole('combobox'), '{Backspace}{Backspace}');
    expect(screen.getByTestId('text').textContent).toBe('');
  });

  it('reads the existing tags of all jobs from /api/jobs when none are given', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ job: { id: 'j1', tags: ['permanent'] } }, { job: { id: 'j2' } }, { job: { id: 'j3', tags: ['permanent', 'temp'] } }],
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    function Fetching(): React.ReactElement {
      const [text, setText] = useState('');
      return <TagsField value={text} onChange={setText} />;
    }
    render(<Fetching />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/jobs'));
    await user.type(screen.getByRole('combobox'), 'perm');
    await waitFor(() => expect(screen.getByRole('option', { name: /permanent/ })).toHaveTextContent('2'));
  });

  it('says so, in the field and the console, when the tags cannot be read, and still accepts typed tags', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = userEvent.setup();
    function Fetching(): React.ReactElement {
      const [text, setText] = useState('');
      return <><TagsField value={text} onChange={setText} /><output data-testid="text">{text}</output></>;
    }
    render(<Fetching />);
    expect(await screen.findByText(/Tag suggestions unavailable: GET \/api\/jobs answered 503/)).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('orch status'));
    await user.type(screen.getByRole('combobox'), 'solo{Enter}');
    expect(screen.getByTestId('text')).toHaveTextContent('solo');
    warn.mockRestore();
  });
});
