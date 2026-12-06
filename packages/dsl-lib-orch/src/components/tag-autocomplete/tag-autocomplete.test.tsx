import React, { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AbExperiments } from '@wadeck-app/dsl-ui';
import type { TagAutocompleteProps } from './tag-field.js';
import { TagsCombobox } from './TagsCombobox.js';
import { TagsField } from '../TagsField.js';
import { TagsGhost } from './TagsGhost.js';
import { TagsHint } from './TagsHint.js';
import { TagsPalette } from './TagsPalette.js';
import { TagsTypeahead } from './TagsTypeahead.js';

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
  ['ghost', TagsGhost],
  ['combobox', TagsCombobox],
  ['hint', TagsHint],
  ['palette', TagsPalette],
  ['typeahead', TagsTypeahead],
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

describe('ghost variant', () => {
  it('shows the completion in grey and only inserts it on Tab, still without adding it', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsGhost} />);
    await user.type(input(), 'perm');
    expect(screen.getByTestId('tag-ghost')).toHaveTextContent('anent');
    expect(input().value).toBe('perm');
    await user.keyboard('{Tab}');
    expect(input().value).toBe('permanent');
    expect(stored()).toEqual([]);
    await user.keyboard('{Enter}');
    expect(stored()).toEqual(['permanent']);
  });

  it('accepts with Right-arrow at the end of the text', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsGhost} />);
    await user.type(input(), 'te');
    await user.keyboard('{ArrowRight}');
    expect(input().value).toBe('temp');
  });

  it('shows no completion for a word-part, subsequence or typo match', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsGhost} />);
    await user.type(input(), 'ret');
    expect(screen.queryByTestId('tag-ghost')).not.toBeInTheDocument();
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

describe('hint variant', () => {
  it('says what Tab completes to, typo tolerant, and Tab only fills the input', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsHint} />);
    await user.type(input(), 'prem');
    expect(screen.getByText(/^Press/)).toHaveTextContent('Press Tab for “permanent”');
    await user.keyboard('{Tab}');
    expect(input().value).toBe('permanent');
    expect(stored()).toEqual([]);
  });

  it('without a hint, Tab moves on and keeps the typed text', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsHint} />);
    await user.type(input(), 'zzzz{Tab}');
    expect(stored()).toEqual(['zzzz']);
  });

  it('offers existing tags as quick-add buttons, filtered live', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsHint} />);
    expect(screen.getByRole('button', { name: 'Add tag temp' })).toBeInTheDocument();
    await user.type(input(), 'ret');
    expect(screen.queryByRole('button', { name: 'Add tag temp' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add tag daily-retry' }));
    expect(stored()).toEqual(['daily-retry']);
    // The click did not also keep the half-typed "ret".
    expect(input().value).toBe('');
  });
});

describe('palette variant', () => {
  it('lists all tags with usage counts, and a New tag row that shows what Enter creates', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsPalette} />);
    await user.click(input());
    expect(screen.getByRole('option', { name: /permanent/ })).toHaveTextContent('2');
    await user.type(input(), 'perm');
    expect(screen.getAllByRole('option')[0]).toHaveTextContent('+ New tag “perm”');
    await user.keyboard('{Enter}');
    expect(stored()).toEqual(['perm']);
  });

  it('picks several tags without closing, and a second pick of a tag removes it', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsPalette} />);
    await user.type(input(), 'perm{ArrowDown}{Enter}');
    expect(stored()).toEqual(['permanent']);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /temp/ }));
    expect(stored()).toEqual(['permanent', 'temp']);
    await user.click(screen.getByRole('option', { name: /temp/ }));
    expect(stored()).toEqual(['permanent']);
  });

  it('subsequence scoring finds permanent from prmnt', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsPalette} />);
    await user.type(input(), 'prmnt');
    expect(screen.getByRole('option', { name: /permanent/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /^temp/ })).not.toBeInTheDocument();
  });
});

describe('typeahead variant', () => {
  it('shows a new badge while the text matches no existing tag, existing when it does', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsTypeahead} />);
    await user.type(input(), 'perm');
    expect(screen.getByTestId('tag-badge')).toHaveTextContent('new');
    await user.type(input(), 'anent');
    expect(screen.getByTestId('tag-badge')).toHaveTextContent('existing');
    await user.clear(input());
    expect(screen.queryByTestId('tag-badge')).not.toBeInTheDocument();
  });

  it('shows ghost text and ranked suggestions, takes neither on Enter', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsTypeahead} />);
    await user.type(input(), 'perm');
    expect(screen.getByTestId('tag-ghost')).toHaveTextContent('anent');
    expect(screen.getAllByRole('option')[0]).toHaveTextContent('permanent');
    await user.keyboard('{Enter}');
    expect(stored()).toEqual(['perm']);
  });

  it('draws the grey suffix after perm while the list is open and the new badge is shown, next to existing chips', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsTypeahead} initial={['test', 'prod']} />);
    await user.click(input());
    await user.type(input(), 'perm');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByTestId('tag-badge')).toHaveTextContent('new');
    expect(screen.getByTestId('tag-ghost')).toHaveTextContent('permanent');
    expect(screen.getByTestId('tag-ghost').lastElementChild).toHaveTextContent('anent');
  });

  it('takes a suggestion with ArrowDown + Enter', async () => {
    const user = userEvent.setup();
    render(<Harness Variant={TagsTypeahead} />);
    await user.type(input(), 'te{ArrowDown}{Enter}');
    expect(stored()).toEqual(['temp']);
  });
});

describe('TagsField (the A/B host of the job form)', () => {
  function Host({ existing = EXISTING }: { existing?: string[] }): React.ReactElement {
    const [text, setText] = useState('a, b');
    return (
      <AbExperiments enabled>
        <TagsField value={text} onChange={setText} existingTags={existing} />
        <output data-testid="text">{text}</output>
      </AbExperiments>
    );
  }

  it('renders the combobox by default (the variant chosen for the form), the plain field stays available as "baseline"', () => {
    window.history.replaceState({}, '', '/');
    const { unmount } = render(<Host />);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(screen.queryByLabelText('Tags (comma-separated)')).toBeNull();
    unmount();
    window.history.replaceState({}, '', '/?ab.job-tags-autocomplete=baseline');
    render(<Host />);
    expect(screen.getByLabelText('Tags (comma-separated)')).toHaveValue('a, b');
  });

  it('renders the chosen variant and keeps the stored text comma-separated', async () => {
    window.history.replaceState({}, '', '/?ab.job-tags-autocomplete=combobox');
    const user = userEvent.setup();
    render(<Host />);
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    await user.type(screen.getByRole('combobox'), 'perm{Enter}');
    expect(screen.getByTestId('text')).toHaveTextContent('a, b, perm');
  });

  it('an emptied tag list stores an empty text, so the form can clear the tags', async () => {
    window.history.replaceState({}, '', '/?ab.job-tags-autocomplete=ghost');
    const user = userEvent.setup();
    render(<Host />);
    await user.type(screen.getByRole('combobox'), '{Backspace}{Backspace}');
    expect(screen.getByTestId('text').textContent).toBe('');
  });

  it('reads the existing tags of all jobs from /api/jobs when none are given', async () => {
    window.history.replaceState({}, '', '/?ab.job-tags-autocomplete=combobox');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ job: { id: 'j1', tags: ['permanent'] } }, { job: { id: 'j2' } }, { job: { id: 'j3', tags: ['permanent', 'temp'] } }],
    });
    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();
    function Fetching(): React.ReactElement {
      const [text, setText] = useState('');
      return <AbExperiments enabled><TagsField value={text} onChange={setText} /></AbExperiments>;
    }
    render(<Fetching />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/jobs'));
    await user.type(screen.getByRole('combobox'), 'perm');
    await waitFor(() => expect(screen.getByRole('option', { name: /permanent/ })).toHaveTextContent('2'));
  });

  it('says so, in the field and the console, when the tags cannot be read, and still accepts typed tags', async () => {
    window.history.replaceState({}, '', '/?ab.job-tags-autocomplete=combobox');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const user = userEvent.setup();
    function Fetching(): React.ReactElement {
      const [text, setText] = useState('');
      return <AbExperiments enabled><TagsField value={text} onChange={setText} /><output data-testid="text">{text}</output></AbExperiments>;
    }
    render(<Fetching />);
    expect(await screen.findByText(/Tag suggestions unavailable: GET \/api\/jobs answered 503/)).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('orch status'));
    await user.type(screen.getByRole('combobox'), 'solo{Enter}');
    expect(screen.getByTestId('text')).toHaveTextContent('solo');
    warn.mockRestore();
  });
});
