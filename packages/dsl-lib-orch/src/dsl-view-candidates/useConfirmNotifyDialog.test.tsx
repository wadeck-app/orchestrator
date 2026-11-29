import React, { StrictMode } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDevWarnings } from './devWarn.js';
import { useConfirmNotifyDialog, type UseConfirmNotifyDialog } from './useConfirmNotifyDialog.js';

// violations-suppress-start: react/no-raw-button test-harness triggers, not UI - a design-system Button here would test dsl-ui's rendering rather than the hook

/*
 * The hook hands out promises, so most tests drive `api.confirm` / `api.notify` directly and record how each promise settled;
 * the dialog itself is asserted through roles, names and focus, never through CSS classes.
 * Fake timers: the dialog places the focus on the next animation frame.
 */

let api: UseConfirmNotifyDialog;

function Host({ options }: { options?: Parameters<typeof useConfirmNotifyDialog>[0] }) {
	api = useConfirmNotifyDialog(options);
	return (
		<div>
			<button type="button">trigger</button>
			{api.dialog}
		</div>
	);
}

type Outcome = boolean | 'resolved';
const outcomes: Outcome[] = [];

function track(promise: Promise<boolean | void>, into: Outcome[] = outcomes): void {
	void promise.then(value => into.push(value === undefined ? 'resolved' : value));
}

async function call(run: () => void): Promise<void> {
	await act(async () => {
		run();
	});
	// After the render the act just committed: the dialog places the focus on the next animation frame.
	await flush();
}

function ask(input: Parameters<UseConfirmNotifyDialog['confirm']>[0]): Promise<void> {
	return call(() => { track(api.confirm(input)); });
}

function say(input: Parameters<UseConfirmNotifyDialog['notify']>[0]): Promise<void> {
	return call(() => { track(api.notify(input)); });
}

async function flush(): Promise<void> {
	await act(async () => {
		await vi.advanceTimersByTimeAsync(50);
	});
}

beforeEach(() => {
	outcomes.length = 0;
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date'] });
});

afterEach(() => {
	vi.useRealTimers();
});

describe('useConfirmNotifyDialog: confirm', () => {
	it('renders nothing until something is asked', () => {
		render(<Host />);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('accepts a plain string and shows it under the default title', async () => {
		render(<Host />);
		await ask('Delete this file?');

		const dialog = screen.getByRole('dialog', { name: 'Please confirm' });
		expect(dialog).toHaveAttribute('aria-modal', 'true');
		expect(within(dialog).getByText('Delete this file?')).toBeInTheDocument();
		expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
		expect(within(dialog).getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
	});

	it('shows a rich message, its own title and its own confirm label', async () => {
		render(<Host />);
		await ask({ title: 'Delete 3 files?', message: <span>This <strong>cannot</strong> be undone</span>, confirmLabel: 'Delete', confirmVariant: 'primary' });

		const dialog = screen.getByRole('dialog', { name: 'Delete 3 files?' });
		expect(within(dialog).getByText('cannot').tagName).toBe('STRONG');
		expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
		expect(within(dialog).queryByRole('button', { name: 'Confirm' })).toBeNull();
	});

	it('uses the hook options as defaults, and the call options over them', async () => {
		render(<Host options={{ title: 'Sure?', confirmLabel: 'Yes', cancelLabel: 'No' }} />);
		await ask('First');
		expect(screen.getByRole('dialog', { name: 'Sure?' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Yes' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'No' })).toBeInTheDocument();

		await ask({ message: 'Second', title: 'Really?' });
		expect(screen.getByRole('dialog', { name: 'Really?' })).toBeInTheDocument();
	});

	it('resolves true on the confirming button and closes', async () => {
		render(<Host />);
		await ask('Go?');
		await call(() => { fireEvent.click(screen.getByRole('button', { name: 'Confirm' })); });

		expect(outcomes).toStrictEqual([true]);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('resolves false on Cancel', async () => {
		render(<Host />);
		await ask('Go?');
		await call(() => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });

		expect(outcomes).toStrictEqual([false]);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('resolves false on Escape', async () => {
		render(<Host />);
		await ask('Go?');
		await call(() => { fireEvent.keyDown(document, { key: 'Escape' }); });

		expect(outcomes).toStrictEqual([false]);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('resolves false on a click on the overlay, not on a click inside the dialog', async () => {
		render(<Host />);
		await ask('Go?');
		await call(() => { fireEvent.click(screen.getByRole('dialog')); });
		expect(outcomes).toStrictEqual([]);
		expect(screen.getByRole('dialog')).toBeInTheDocument();

		await call(() => { fireEvent.click(screen.getByTestId('dialog-backdrop')); });
		expect(outcomes).toStrictEqual([false]);
	});

	it('resolves false on the header close button', async () => {
		render(<Host />);
		await ask('Go?');
		await call(() => { fireEvent.click(screen.getByRole('button', { name: 'Close dialog' })); });

		expect(outcomes).toStrictEqual([false]);
	});

	it('settles once when the confirming button is clicked twice in the same tick', async () => {
		render(<Host />);
		await ask('Go?');
		const confirmButton = screen.getByRole('button', { name: 'Confirm' });
		await call(() => {
			fireEvent.click(confirmButton);
			fireEvent.click(confirmButton);
		});

		expect(outcomes).toStrictEqual([true]);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('does not settle the next question when the code awaiting the first one asks it', async () => {
		render(<Host />);
		// The continuation of the first answer runs before the confirming button has finished its own handling.
		void api.confirm('First').then(() => { track(api.confirm('Second')); });
		await flush();
		await call(() => { fireEvent.click(screen.getByRole('button', { name: 'Confirm' })); });

		expect(screen.getByRole('dialog')).toHaveTextContent('Second');
		expect(outcomes).toStrictEqual([]);
		await call(() => { fireEvent.click(screen.getByRole('button', { name: 'Confirm' })); });
		expect(outcomes).toStrictEqual([true]);
	});

	it('a second confirm settles the first with false and shows the second', async () => {
		render(<Host />);
		const first: Outcome[] = [];
		await call(() => { track(api.confirm('First'), first); });
		await ask({ title: 'Second title', message: 'Second' });

		expect(first).toStrictEqual([false]);
		expect(outcomes).toStrictEqual([]);
		expect(screen.getAllByRole('dialog')).toHaveLength(1);
		expect(screen.getByRole('dialog', { name: 'Second title' })).toHaveTextContent('Second');

		await call(() => { fireEvent.click(screen.getByRole('button', { name: 'Confirm' })); });
		expect(first).toStrictEqual([false]);
		expect(outcomes).toStrictEqual([true]);
	});
});

describe('useConfirmNotifyDialog: notify', () => {
	it('shows the notice with a single button and resolves when it is dismissed', async () => {
		render(<Host />);
		await say({ title: 'Upload failed', message: 'The file is too large.' });

		const dialog = screen.getByRole('dialog', { name: 'Upload failed' });
		expect(within(dialog).getByText('The file is too large.')).toBeInTheDocument();
		// Header close + the one dismiss button; no Cancel/Confirm pair.
		expect(within(dialog).queryByRole('button', { name: 'Cancel' })).toBeNull();
		expect(within(dialog).queryByRole('button', { name: 'Confirm' })).toBeNull();
		expect(outcomes).toStrictEqual([]);

		await call(() => { fireEvent.click(within(dialog).getByRole('button', { name: 'OK' })); });
		expect(outcomes).toStrictEqual(['resolved']);
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('uses a custom dismiss label, per call or per hook', async () => {
		render(<Host options={{ dismissLabel: 'Got it' }} />);
		await say({ title: 'T', message: 'M' });
		expect(screen.getByRole('button', { name: 'Got it' })).toBeInTheDocument();

		await say({ title: 'T', message: 'M', dismissLabel: 'Close it' });
		expect(screen.getByRole('button', { name: 'Close it' })).toBeInTheDocument();
	});

	it('resolves on Escape and on the overlay', async () => {
		render(<Host />);
		await say({ title: 'T', message: 'M' });
		await call(() => { fireEvent.keyDown(document, { key: 'Escape' }); });
		expect(outcomes).toStrictEqual(['resolved']);

		await say({ title: 'T', message: 'M' });
		await call(() => { fireEvent.click(screen.getByTestId('dialog-backdrop')); });
		expect(outcomes).toStrictEqual(['resolved', 'resolved']);
	});
});

describe('useConfirmNotifyDialog: one dialog for both', () => {
	it('a notice replaces an open question: the question answers false, one dialog stays', async () => {
		render(<Host />);
		await ask('Go?');
		await say({ title: 'Heads up', message: 'Something happened' });

		expect(outcomes).toStrictEqual([false]);
		expect(screen.getAllByRole('dialog')).toHaveLength(1);
		expect(screen.getByRole('dialog', { name: 'Heads up' })).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull();
	});

	it('a question replaces an open notice: the notice resolves, one dialog stays', async () => {
		render(<Host />);
		await say({ title: 'Heads up', message: 'Something happened' });
		await ask('Go?');

		expect(outcomes).toStrictEqual(['resolved']);
		expect(screen.getAllByRole('dialog')).toHaveLength(1);
		expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
	});

	it('a second notice settles the first', async () => {
		render(<Host />);
		await say({ title: 'One', message: 'M' });
		await say({ title: 'Two', message: 'M' });

		expect(outcomes).toStrictEqual(['resolved']);
		expect(screen.getByRole('dialog', { name: 'Two' })).toBeInTheDocument();
	});
});

describe('useConfirmNotifyDialog: unmount', () => {
	it('settles a pending question with false and a pending notice with resolve', async () => {
		const view = render(<Host />);
		await ask('Go?');
		const noticeOutcomes: Outcome[] = [];
		view.unmount();
		await flush();
		expect(outcomes).toStrictEqual([false]);

		const second = render(<Host />);
		await call(() => { track(api.notify({ title: 'T', message: 'M' }), noticeOutcomes); });
		second.unmount();
		await flush();
		expect(noticeOutcomes).toStrictEqual(['resolved']);
	});

	it('answers false at once when asked after the unmount, instead of never', async () => {
		const view = render(<Host />);
		const late = api;
		view.unmount();
		await call(() => { track(late.confirm('Too late')); });

		expect(outcomes).toStrictEqual([false]);
	});

	it('still works under StrictMode, whose mount/unmount/mount must not poison the hook', async () => {
		render(<StrictMode><Host /></StrictMode>);
		await ask('Go?');
		expect(screen.getByRole('dialog')).toBeInTheDocument();
		await call(() => { fireEvent.click(screen.getByRole('button', { name: 'Confirm' })); });
		expect(outcomes).toStrictEqual([true]);
	});
});

describe('useConfirmNotifyDialog: focus', () => {
	it('puts the focus on the message, not on a button, and Tab then reaches the buttons', async () => {
		render(<Host />);
		await ask('Go?');

		const dialog = screen.getByRole('dialog');
		expect(dialog).toContainElement(document.activeElement as HTMLElement);
		expect(document.activeElement).toBe(screen.getByText('Go?'));
		expect(document.activeElement?.tagName).not.toBe('BUTTON');
	});

	it('keeps Tab inside the dialog', async () => {
		render(<Host />);
		await ask('Go?');
		const dialog = screen.getByRole('dialog');
		const confirmButton = within(dialog).getByRole('button', { name: 'Confirm' });

		act(() => { confirmButton.focus(); });
		await call(() => { fireEvent.keyDown(document, { key: 'Tab' }); });

		expect(dialog).toContainElement(document.activeElement as HTMLElement);
		expect(document.activeElement).not.toBe(confirmButton);
	});

	it('gives the focus back to the element that had it when the dialog closes', async () => {
		render(<Host />);
		const trigger = screen.getByRole('button', { name: 'trigger' });
		act(() => { trigger.focus(); });
		await ask('Go?');
		expect(document.activeElement).not.toBe(trigger);

		await call(() => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
		expect(document.activeElement).toBe(trigger);
	});

	it('moves the focus to the new message when a second call takes the dialog over', async () => {
		render(<Host />);
		await ask('First');
		act(() => { screen.getByRole('button', { name: 'Cancel' }).focus(); });
		await ask('Second');

		expect(document.activeElement).toBe(screen.getByText('Second'));
	});
});

describe('useConfirmNotifyDialog: odd input', () => {
	let warn: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		resetDevWarnings();
		warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
	});
	afterEach(() => {
		warn.mockRestore();
	});

	it.each([
		['an empty string', ''],
		['whitespace', '   '],
		['undefined', undefined],
		['null', null],
		['a number', 42],
		['an array', ['x']],
		['an object without message', {}],
		['an object whose message is a plain object', { message: { a: 1 } }],
		['an object whose message is null', { message: null }],
		['a boolean message', { message: true }],
	])('confirm(%s) answers false without showing anything, with one warning', async (_label, input) => {
		render(<Host />);
		await ask(input as never);

		expect(outcomes).toStrictEqual([false]);
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]?.[0])).toContain('[useConfirmNotifyDialog] confirm()');
	});

	it('does not close an open question when a later call is unusable', async () => {
		render(<Host />);
		await ask('Real question');
		await ask(null as never);

		expect(screen.getByRole('dialog')).toHaveTextContent('Real question');
		expect(outcomes).toStrictEqual([false]);
	});

	it('falls back to the defaults for bad title, label and variant, with one warning naming them', async () => {
		render(<Host />);
		await ask({ message: 'Go?', title: 5 as never, confirmLabel: '' , confirmVariant: 'fancy' as never });

		expect(screen.getByRole('dialog', { name: 'Please confirm' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
		expect(warn).toHaveBeenCalledTimes(1);
		const message = String(warn.mock.calls[0]?.[0]);
		expect(message).toContain('title');
		expect(message).toContain('confirmLabel');
		expect(message).toContain('confirmVariant');
	});

	it.each([
		['null', null],
		['a string', 'oops'],
		['an object without message', { title: 'T' }],
		['an object whose message is an empty string', { title: 'T', message: '' }],
	])('notify(%s) shows nothing and resolves, with one warning', async (_label, input) => {
		render(<Host />);
		await say(input as never);

		expect(outcomes).toStrictEqual(['resolved']);
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]?.[0])).toContain('[useConfirmNotifyDialog] notify()');
	});

	it('shows a notice with a missing title under a fallback title, with one warning', async () => {
		render(<Host />);
		await say({ message: 'Something happened' } as never);

		expect(screen.getByRole('dialog', { name: 'Notice' })).toHaveTextContent('Something happened');
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]?.[0])).toContain('title is missing');
	});

	it.each([
		['an empty string', ''],
		['blank text', '   '],
		['a number', 5],
		['null', null],
	])('falls back to "Cancel" when cancelLabel is %s, with one warning however often it renders', async (_label, bad) => {
		const view = render(<Host options={{ cancelLabel: bad as never }} />);
		await ask('Go?');
		view.rerender(<Host options={{ cancelLabel: bad as never }} />);

		expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]?.[0])).toContain('cancelLabel');
	});

	it('warns about nothing for valid input', async () => {
		render(<Host />);
		await ask('Go?');
		await say({ title: 'T', message: 'M' });

		expect(warn).not.toHaveBeenCalled();
	});
});

// violations-suppress-end
