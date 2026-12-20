import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloatingStack } from './FloatingStack.js';
import { resetAuthoringMistakes } from './reportAuthoringMistake.js';

beforeEach(() => resetAuthoringMistakes());
afterEach(() => vi.restoreAllMocks());

describe('FloatingStack', () => {
	it('is one named live region: role alert, polite, named by its label', () => {
		render(<FloatingStack label="Failed runs"><p>one</p></FloatingStack>);
		const region = screen.getByRole('alert', { name: 'Failed runs' });
		expect(region).toHaveAttribute('aria-live', 'polite');
		expect(region).toHaveTextContent('one');
	});

	// The column is wider than a small child: its empty width must not block what is under it (another module's send button).
	it('lets clicks through beside its content, and takes them on its children', () => {
		render(<FloatingStack label="Notices" align="end"><p>one</p></FloatingStack>);
		const region = screen.getByRole('alert', { name: 'Notices' });
		expect(region.className).toContain('pointer-events-none');
		expect(region.className).toContain('[&>*]:pointer-events-auto');
		expect(region.className).toContain('items-end');
	});

	it('renders its children in order and nothing else', () => {
		render(<FloatingStack label="Notices"><p>first</p><p>second</p></FloatingStack>);
		const region = screen.getByRole('alert');
		expect(Array.from(region.children).map(c => c.textContent)).toEqual(['first', 'second']);
	});

	it('stays in the page, empty, with no children: a live region must exist before its content', () => {
		render(<FloatingStack label="Notices" />);
		const region = screen.getByRole('alert', { name: 'Notices' });
		expect(region).toBeEmptyDOMElement();
	});

	it('keeps the same region element when a notice arrives later', () => {
		const { rerender } = render(<FloatingStack label="Notices" />);
		const region = screen.getByRole('alert');
		rerender(<FloatingStack label="Notices"><p>late</p></FloatingStack>);
		expect(screen.getByRole('alert')).toBe(region);
		expect(region).toHaveTextContent('late');
	});

	it('is pinned to the bottom right by default', () => {
		render(<FloatingStack label="Notices" />);
		const region = screen.getByRole('alert');
		expect(region).toHaveClass('fixed', 'bottom-4', 'right-4');
	});

	it.each([
		['bottom-left', ['bottom-4', 'left-4']],
		['top-right', ['top-4', 'right-4']],
		['top-left', ['top-4', 'left-4']],
	] as const)('is pinned to the %s corner', (corner, classes) => {
		render(<FloatingStack label="Notices" corner={corner} />);
		const region = screen.getByRole('alert');
		expect(region).toHaveClass('fixed', ...classes);
		expect(region).not.toHaveClass('bottom-right');
	});

	it('warns once, and still renders, when the label is empty', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { rerender } = render(<FloatingStack label=""><p>kept</p></FloatingStack>);
		rerender(<FloatingStack label=""><p>kept</p></FloatingStack>);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(warn.mock.calls[0][0]).toContain('`label` is empty');
		expect(screen.getByText('kept')).toBeInTheDocument();
	});

	it('does not warn for a normal label', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		render(<FloatingStack label="Notices" />);
		expect(warn).not.toHaveBeenCalled();
	});

	it('warns on an unknown corner and falls back to the bottom right', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		render(<FloatingStack label="Notices" corner={'middle' as never} />);
		expect(warn).toHaveBeenCalledWith(expect.stringContaining('unknown corner "middle"'));
		expect(screen.getByRole('alert')).toHaveClass('bottom-4', 'right-4');
	});
});
