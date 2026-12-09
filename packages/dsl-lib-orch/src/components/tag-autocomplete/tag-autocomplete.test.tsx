import React, { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TagAutocompleteProps } from './tag-field.js';
import { TagsCombobox } from '../forks/TagsCombobox.js';
import { TagsField } from '../TagsField.js';

// permanent is used by two jobs, so it carries a count of 2.
const EXISTING = ['permanent', 'permanent', 'temp', 'daily-retry'];

type Variant = (props: TagAutocompleteProps) => React.ReactElement;

function Harness({ Variant, initial = [] }: { Variant: Variant; initial?: string[] }): React.ReactElement {
  const [value, setValue] = useState<string[]>(initial);
  return (
    <form onSubmit={e => e.preventDefault()}>
      <Variant existing={EXISTING} value={value} onChange={setValue} label="Tags" placeholder="scraper" />
      <output data-testid="value">{JSON.stringify(value)}</output>
      {/* violations-suppress: react/no-raw-button test focus target */}
      <button type="button">elsewhere</button>
    </form>
  );
}

const stored = (): string[] => JSON.parse(screen.getByTestId('value').textContent ?? '[]') as string[];
const input = (): HTMLInputElement => screen.getByLabelText('Tags') as HTMLInputElement;

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, '', '/');
  window.localStorage.clear();
});

const VARIANTS: [string, Variant][] = [
  ['combobox', TagsCombobox],
];

describe.each(VARIANTS)('%s variant, shared behaviour', (_name, Variant) => {
  it('renders a labelled input and the committed tags as chips', () => {
    render(<Harness Variant={Variant} initial={['alpha']} />);
    expect(input()).toBeInTheDocument();
    expect(screen.getByText('alpha')).toBeInTheDocument();
  });

  it('never forces a suggestion: Enter keeps exactly what was typed', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={Variant} />);
    await user.type(input(), 'perm{Enter}');
    expect(stored()).toEqual(['perm']);
    expect(input().value).toBe('');
  });

  it('keeps a typo as typed on Enter instead of correcting it', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={Variant} />);
    await user.type(input(), 'prem{Enter}');
    expect(stored()).toEqual(['prem']);
  });

  it('commits the typed text on a comma', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={Variant} />);
    await user.type(input(), 'perm,');
    expect(stored()).toEqual(['perm']);
    expect(input().value).toBe('');
    await user.type(input(), 'a, b,');
    expect(stored()).toEqual(['perm', 'a', 'b']);
  });

  it('splits a pasted list on commas', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={Variant} />);
    await user.click(input());
    await user.paste('one, two,three');
    expect(stored()).toEqual(['one', 'two']);
    expect(input().value).toBe('three');
  });

  it('Backspace in an empty input removes the last chip, and only then', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={Variant} initial={['a', 'b']} />);
    await user.type(input(), 'x{Backspace}');
    expect(stored()).toEqual(['a', 'b']);
    await user.keyboard('{Backspace}');
    expect(stored()).toEqual(['a']);
  });

  it('removes a chip with its button', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={Variant} initial={['a', 'b']} />);
    await user.click(screen.getByRole('button', { name: 'Remove tag a' }));
    expect(stored()).toEqual(['b']);
  });

  it('does not add a tag twice, nor an empty one', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={Variant} initial={['a']} />);
    await user.type(input(), 'a{Enter}');
    await user.type(input(), '   {Enter}');
    expect(stored()).toEqual(['a']);
  });

  it('keeps what was typed when focus leaves the field, so a save does not lose it', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={Variant} />);
    await user.type(input(), 'pending');
    await user.click(screen.getByRole('button', { name: 'elsewhere' }));
    expect(stored()).toEqual(['pending']);
  });

  it('does not submit the surrounding form on Enter while typing', async () => {
    const submit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const user = userEvent.setup();
    function InForm(): React.ReactElement {
      const [value, setValue] = useState<string[]>([]);
      return <form onSubmit={submit}><Variant existing={EXISTING} value={value} onChange={setValue} label="Tags" /></form>;
    }
    render(<InForm />);
    await user.type(input(), 'perm{Enter}');
    expect(submit).not.toHaveBeenCalled();
  });
});

describe('combobox variant', () => {
  it('lists fuzzy matches with the matched letters highlighted and a last Create row', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsCombobox} />);
    await user.type(input(), 'ret');
    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveTextContent('daily-retry');
    expect(options[0].querySelectorAll('strong')).toHaveLength(3);
    expect(options[options.length - 1]).toHaveTextContent('Create “ret”');
  });

  it('chooses nothing until an arrow key is used, then Enter takes the row', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsCombobox} />);
    await user.type(input(), 'perm');
    expect(input()).not.toHaveAttribute('aria-activedescendant');
    expect(screen.getAllByRole('option').every(o => o.getAttribute('aria-selected') === 'false')).toBe(true);
    await user.keyboard('{ArrowDown}');
    expect(input()).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[0].id);
    await user.keyboard('{Enter}');
    expect(stored()).toEqual(['permanent']);
  });

  it('Tab takes the arrowed row; without an arrowed row it leaves the field and keeps the typed text', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsCombobox} />);
    await user.type(input(), 'perm{ArrowDown}{Tab}');
    expect(stored()).toEqual(['permanent']);
    await user.type(input(), 'ne{Tab}');
    expect(stored()).toEqual(['permanent', 'ne']);
  });

  it('arrowing to the Create row creates the typed text', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsCombobox} />);
    await user.type(input(), 'perm{ArrowDown}{ArrowDown}{Enter}');
    expect(stored()).toEqual(['perm']);
  });

  it('picks a row with the mouse and closes on Escape', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsCombobox} />);
    await user.type(input(), 'te');
    await user.click(screen.getByRole('option', { name: /temp/ }));
    expect(stored()).toEqual(['temp']);
    await user.type(input(), 'perm{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input().value).toBe('perm');
  });

  it('shows no suggestion row for text that matches nothing, only Create', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsCombobox} />);
    await user.type(input(), 'zzzz');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('Create “zzzz”');
  });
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

  it('renders the chosen variant and keeps the stored text comma-separated', async () => {
    const user = userEvent.setup();
    render(<Host />);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    await user.type(screen.getByRole('combobox'), 'perm{Enter}');
    expect(screen.getByTestId('text')).toHaveTextContent('a, b, perm');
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
