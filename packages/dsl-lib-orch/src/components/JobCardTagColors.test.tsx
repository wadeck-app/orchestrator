import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import { JobCard } from './JobCard.js';
import { TAG_HUES, tagHue } from '../tag-hue.js';
import type { Job } from '../types.js';

// The colour of a tag pill is a pure function of its name: the same tag has the same colour on every card and after
// every reload. The palette is dsl-ui's Badge hues; their contrast is test/tag-colors.test.ts.
const BASE: Job = { id: 'j1', type: 'cron', label: 'Job A', command: 'node a.js', enabled: true, triggerMode: 'fire-and-forget', schedule: '0 10 * * *' };

function renderCard(tags: string[] | undefined, id = 'j1') {
  return render(
    <MemoryRouter>
      <JobCard job={{ ...BASE, id, label: `Job ${id}`, tags }} runHistory={[]} onTrigger={vi.fn()} onToggle={vi.fn()} />
    </MemoryRouter>,
  );
}

/** The hue of the pill showing `tag`. */
function hueOf(tag: string, scope: HTMLElement = document.body): string {
  const pill = Array.from(scope.querySelectorAll('[data-job-tag]')).find(s => s.textContent === tag);
  if (!pill) {
    throw new Error(`No pill for tag "${tag}" found`);
  }
  return pill.getAttribute('data-tag-hue')!;
}

describe('tag colours on a job card', () => {
  it('gives the same tag the same colour on two different cards', () => {
    const first = renderCard(['deploy', 'db'], 'one');
    const a = [hueOf('deploy', first.container), hueOf('db', first.container)];
    first.unmount();

    const second = renderCard(['db', 'deploy', 'extra'], 'two');
    expect([hueOf('deploy', second.container), hueOf('db', second.container)]).toEqual(a);
  });

  it('does not depend on the position of the tag or on the other tags', () => {
    const alone = renderCard(['nightly']);
    const hue = hueOf('nightly', alone.container);
    alone.unmount();

    const crowded = renderCard(['x', 'y', 'z', 'nightly']);
    expect(hueOf('nightly', crowded.container)).toBe(hue);
  });

  // Golden values: the slot (the hash modulo six) is what users have seen so far, a change of the hash would recolour every tag.
  it.each([
    ['a', 2],
    ['b', 3],
    ['f', 1],
    ['ab', 4],
  ])('tag "%s" is drawn with palette slot %i', (tag, slot) => {
    const { container } = renderCard([tag]);
    expect(hueOf(tag, container)).toBe(TAG_HUES[slot - 1]);
    expect(tagHue(tag)).toBe(TAG_HUES[slot - 1]);
  });

  it('spreads six consecutive names over the six slots', () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f'];
    const { container } = renderCard(names);
    const hues = names.map(t => hueOf(t, container));
    expect([...hues].sort()).toEqual([...TAG_HUES].sort());
  });

  it('is case sensitive: "Prod" and "prod" are two tags', () => {
    const { container } = renderCard(['Prod', 'prod']);
    // 'P' = 80 and 'p' = 112 differ by 32, so the first letter alone moves the hash by 32 * 31^3, not a multiple of 6
    expect(hueOf('Prod', container)).not.toBe(hueOf('prod', container));
  });

  it.each([
    ['a very long name', 'x'.repeat(500)],
    ['an emoji', '\u{1F680} launch'],
    ['accents', 'été'],
    ['a space only', ' '],
  ])('always yields a real palette hue for %s', (_what, tag) => {
    const { container } = renderCard([tag]);
    expect(TAG_HUES).toContain(hueOf(tag, container));
  });

  it('draws one pill per tag and none for a job without tags', () => {
    const { container } = renderCard(['one', 'two']);
    expect(Array.from(container.querySelectorAll('[data-job-tag]')).map(s => s.textContent)).toEqual(['one', 'two']);
    expect(screen.getByText('one')).toBeInTheDocument();
    expect(screen.getByText('two')).toBeInTheDocument();

    const none = renderCard(undefined, 'untagged');
    expect(none.container.querySelectorAll('[data-job-tag]')).toHaveLength(0);
  });
});
