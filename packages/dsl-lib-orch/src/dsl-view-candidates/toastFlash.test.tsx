import React, { StrictMode } from 'react';
import { act, render, screen } from '@testing-library/react';
import { ToastContext, ToastProvider } from '@wadeck-app/dsl-ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	DEFAULT_TOAST_FLASH_KEY,
	DEFAULT_TOAST_FLASH_MAX_AGE_MS,
	TOAST_FLASH_MAX_LENGTH,
	ToastFlashHost,
	flash,
	type UseToastFlashOptions,
} from './toastFlash.js';

/*
 * "The next page" is a fresh render of a tree that contains the host: a full page load destroys React state, so every test
 * unmounts the page it flashed from before mounting the next one.
 * Fake timers (with Date): the age limit and the toast's own auto-dismiss are both clock-driven.
 */

const KEY = DEFAULT_TOAST_FLASH_KEY;

function Page({ host }: { host?: UseToastFlashOptions | false }) {
	return (
		<ToastProvider>
			{host === false ? null : <ToastFlashHost {...host} />}
			<p>page content</p>
		</ToastProvider>
	);
}

function nextPage(host?: UseToastFlashOptions | false) {
	return render(<Page host={host} />);
}

async function settleTimers(ms = 0): Promise<void> {
	await act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});
}

function stored(key = KEY): unknown {
	const raw = sessionStorage.getItem(key);
	return raw === null ? null : JSON.parse(raw);
}

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
	vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
	warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	// Mocks first: a replaced storage getter or method would make the clear below throw.
	vi.restoreAllMocks();
	sessionStorage.clear();
	vi.useRealTimers();
});

describe('flash + ToastFlashHost', () => {
	it.each([
		['success', 'status'],
		['info', 'status'],
		['error', 'alert'],
	] as const)('shows a flashed %s message as a %s, with its own text', async (kind, role) => {
		flash(kind, `Message of kind ${kind}`);
		nextPage();
		await settleTimers();

		expect(screen.getByRole(role)).toHaveTextContent(`Message of kind ${kind}`);
		expect(screen.queryByRole(role === 'status' ? 'alert' : 'status')).toBeNull();
	});

	it.each(['success', 'error', 'info'] as const)('raises a flashed %s message through the toast method of that kind, and no other', async kind => {
		const calls: string[] = [];
		const record = (name: string) => (message: string) => {
			calls.push(`${name}:${message}`);
		};
		flash(kind, 'Hello');
		render(
			<ToastContext.Provider value={{ success: record('success'), error: record('error'), info: record('info') }}>
				<ToastFlashHost />
			</ToastContext.Provider>
		);
		await settleTimers();

		expect(calls).toStrictEqual([`${kind}:Hello`]);
	});

	it('shows nothing and warns about nothing when nothing was flashed', async () => {
		nextPage();
		await settleTimers();

		expect(screen.queryByRole('status')).toBeNull();
		expect(screen.queryByRole('alert')).toBeNull();
		expect(warn).not.toHaveBeenCalled();
	});

	it('does not show it on the page that flashed it: only a later mount does', async () => {
		const first = nextPage();
		await settleTimers();
		flash('success', 'Saved');
		await settleTimers(5000);
		expect(screen.queryByRole('status')).toBeNull();
		expect(stored()).not.toBeNull();

		first.unmount();
		nextPage();
		await settleTimers();
		expect(screen.getByRole('status')).toHaveTextContent('Saved');
	});

	it('consumes it: removed from storage once shown, and not shown by the page after', async () => {
		flash('success', 'Saved');
		const page = nextPage();
		await settleTimers();
		expect(screen.getByRole('status')).toHaveTextContent('Saved');
		expect(sessionStorage.getItem(KEY)).toBeNull();

		page.unmount();
		nextPage();
		await settleTimers();
		expect(screen.queryByRole('status')).toBeNull();
	});

	it('shows it once under StrictMode, whose effects run twice', async () => {
		flash('success', 'Saved');
		render(<StrictMode><Page /></StrictMode>);
		await settleTimers();

		expect(screen.getAllByRole('status')).toHaveLength(1);
	});

	it.each(['success', 'info'] as const)('still dismisses a flashed %s toast by itself under StrictMode', async kind => {
		flash(kind, 'Saved');
		render(<StrictMode><Page /></StrictMode>);
		await settleTimers();
		expect(screen.getAllByRole('status')).toHaveLength(1);

		// Past dsl-ui's auto-dismiss (4 s): the simulated remount must not have left the toast without a timer.
		await settleTimers(10_000);
		expect(screen.queryByRole('status')).toBeNull();
	});

	it('does not announce again when the page re-renders', async () => {
		flash('success', 'Saved');
		const page = nextPage();
		await settleTimers();
		page.rerender(<Page host={{ storageKey: KEY }} />);
		page.rerender(<Page host={{ storageKey: KEY, maxAgeMs: 5 }} />);
		await settleTimers();

		expect(screen.getAllByRole('status')).toHaveLength(1);
		expect(screen.getByRole('status')).not.toHaveTextContent('×2');
	});

	it('keeps only the last of two flashes', async () => {
		flash('error', 'First');
		flash('success', 'Second');
		nextPage();
		await settleTimers();

		expect(screen.getByRole('status')).toHaveTextContent('Second');
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('leaves the toast to dsl-ui afterwards: a success goes away by itself, an error waits for a click', async () => {
		flash('success', 'Saved');
		nextPage().unmount();
		flash('error', 'Broke');
		nextPage();
		await settleTimers();
		expect(screen.getByRole('alert')).toBeInTheDocument();

		sessionStorage.clear();
		flash('success', 'Saved');
		nextPage();
		await settleTimers();
		expect(screen.getByRole('status')).toBeInTheDocument();

		await settleTimers(10_000);
		expect(screen.queryByRole('status')).toBeNull();
		expect(screen.getByRole('alert')).toBeInTheDocument();
	});

	describe('storage key', () => {
		it('defaults to a namespaced key', () => {
			flash('success', 'Saved');
			expect(KEY).toBe('dsl-ui.toast.flash');
			expect(stored()).toMatchObject({ kind: 'success', message: 'Saved' });
		});

		it('a custom key is private to it: the default host does not see it, the matching host does', async () => {
			flash('success', 'For the cart', { storageKey: 'shop.cart.flash' });
			expect(sessionStorage.getItem(KEY)).toBeNull();

			const defaultPage = nextPage();
			await settleTimers();
			expect(screen.queryByRole('status')).toBeNull();
			expect(sessionStorage.getItem('shop.cart.flash')).not.toBeNull();

			defaultPage.unmount();
			nextPage({ storageKey: 'shop.cart.flash' });
			await settleTimers();
			expect(screen.getByRole('status')).toHaveTextContent('For the cart');
			expect(sessionStorage.getItem('shop.cart.flash')).toBeNull();
		});

		it.each([
			['an empty string', ''],
			['blank', '   '],
			['a number', 5],
			['null', null],
		])('falls back to the default key when it is %s, with one warning', async (_label, bad) => {
			flash('success', 'Saved');
			nextPage({ storageKey: bad as never });
			await settleTimers();

			expect(screen.getByRole('status')).toHaveTextContent('Saved');
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]?.[0])).toContain('storageKey');
		});

		it('flash() with a bad key stores under the default key, with one warning', () => {
			flash('success', 'Saved', { storageKey: 7 as never });

			expect(stored()).toMatchObject({ message: 'Saved' });
			expect(warn).toHaveBeenCalledTimes(1);
		});
	});

	describe('plain text only', () => {
		it.each([
			['an image tag', '<img src=x onerror="document.title=\'pwned\'">'],
			['a script tag', '<script>document.title = "pwned"</script>'],
			['an entity', '&lt;b&gt;bold&lt;/b&gt; <b>bold</b>'],
		])('renders %s as text, never as markup', async (_label, message) => {
			flash('success', message);
			const { container } = nextPage();
			await settleTimers();

			expect(screen.getByRole('status')).toHaveTextContent(message);
			expect(container.querySelector('img, script, b')).toBeNull();
			expect(document.body.querySelector('img, script, b')).toBeNull();
			expect(document.title).not.toBe('pwned');
		});
	});

	describe('age limit', () => {
		it('shows a message exactly at the limit', async () => {
			flash('success', 'Saved');
			vi.setSystemTime(Date.now() + DEFAULT_TOAST_FLASH_MAX_AGE_MS);
			nextPage();
			await settleTimers();

			expect(screen.getByRole('status')).toHaveTextContent('Saved');
		});

		it('drops, silently and for good, a message one millisecond past the limit', async () => {
			flash('success', 'Saved');
			vi.setSystemTime(Date.now() + DEFAULT_TOAST_FLASH_MAX_AGE_MS + 1);
			nextPage();
			await settleTimers();

			expect(screen.queryByRole('status')).toBeNull();
			expect(sessionStorage.getItem(KEY)).toBeNull();
			expect(warn).not.toHaveBeenCalled();
		});

		it('takes the limit from maxAgeMs, 0 included', async () => {
			flash('success', 'Saved');
			vi.setSystemTime(Date.now() + 1000);
			nextPage({ maxAgeMs: 999 }).unmount();
			await settleTimers();
			expect(screen.queryByRole('status')).toBeNull();

			flash('success', 'Saved again');
			nextPage({ maxAgeMs: 0 });
			await settleTimers();
			expect(screen.getByRole('status')).toHaveTextContent('Saved again');
		});

		it.each([
			['negative', -1],
			['NaN', Number.NaN],
			['Infinity', Number.POSITIVE_INFINITY],
			['a string', '5000'],
		])('uses the default limit when maxAgeMs is %s, with one warning', async (_label, bad) => {
			flash('success', 'Saved');
			vi.setSystemTime(Date.now() + DEFAULT_TOAST_FLASH_MAX_AGE_MS + 1);
			nextPage({ maxAgeMs: bad as never });
			await settleTimers();

			expect(screen.queryByRole('status')).toBeNull();
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]?.[0])).toContain('maxAgeMs');
		});
	});

	describe('malformed or hostile stored value', () => {
		const now = () => Date.now();
		it.each([
			['not JSON', 'definitely not json'],
			['an unterminated object', '{"kind":"success"'],
			['JSON null', 'null'],
			['a JSON string', '"Saved"'],
			['a JSON number', '42'],
			['a JSON array', '[{"kind":"success","message":"x","at":1}]'],
			['an unknown kind', JSON.stringify({ kind: 'warning', message: 'x', at: now() })],
			['a non-string kind', JSON.stringify({ kind: 3, message: 'x', at: now() })],
			['a missing kind', JSON.stringify({ message: 'x', at: now() })],
			['a kind that is an Object prototype key', JSON.stringify({ kind: 'toString', message: 'x', at: now() })],
			['a numeric message', JSON.stringify({ kind: 'success', message: 12, at: now() })],
			['an object message', JSON.stringify({ kind: 'success', message: { html: '<b>x</b>' }, at: now() })],
			['a null message', JSON.stringify({ kind: 'success', message: null, at: now() })],
			['an empty message', JSON.stringify({ kind: 'success', message: '', at: now() })],
			['a blank message', JSON.stringify({ kind: 'success', message: '   ', at: now() })],
			['a message one character over the limit', JSON.stringify({ kind: 'success', message: 'x'.repeat(TOAST_FLASH_MAX_LENGTH + 1), at: now() })],
			['a huge message', JSON.stringify({ kind: 'success', message: 'x'.repeat(2_000_000), at: now() })],
			['a huge raw value that is not even JSON', 'y'.repeat(2_000_000)],
			['a missing timestamp', JSON.stringify({ kind: 'success', message: 'x' })],
			['a string timestamp', JSON.stringify({ kind: 'success', message: 'x', at: String(now()) })],
		])('drops %s with one warning, shows nothing and empties the slot', async (_label, raw) => {
			sessionStorage.setItem(KEY, raw);
			const page = nextPage();
			await settleTimers();

			expect(screen.queryByRole('status')).toBeNull();
			expect(screen.queryByRole('alert')).toBeNull();
			expect(sessionStorage.getItem(KEY)).toBeNull();
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]?.[0])).toContain('[toastFlash]');
			// The warning never echoes a huge value.
			expect(String(warn.mock.calls[0]?.[0]).length).toBeLessThan(400);

			// And it does not poison the page after it.
			page.unmount();
			flash('success', 'Fine');
			nextPage();
			await settleTimers();
			expect(screen.getByRole('status')).toHaveTextContent('Fine');
		});

		it('accepts a message of exactly the limit', async () => {
			const message = 'x'.repeat(TOAST_FLASH_MAX_LENGTH);
			flash('success', message);
			nextPage();
			await settleTimers();

			expect(screen.getByRole('status')).toHaveTextContent(message);
			expect(warn).not.toHaveBeenCalled();
		});

		it('accepts a message of exactly the limit made of characters JSON escapes', async () => {
			const message = '"\n'.repeat(TOAST_FLASH_MAX_LENGTH / 2);
			flash('info', message);
			nextPage();
			await settleTimers();

			expect(screen.getByRole('status')).toBeInTheDocument();
			expect(warn).not.toHaveBeenCalled();
		});
	});

	describe('flash() with odd arguments stores nothing and warns once', () => {
		it.each([
			['an unknown kind', 'warning', 'x'],
			['an undefined kind', undefined, 'x'],
			['a non-string message', 'success', 5],
			['an undefined message', 'success', undefined],
			['an object message', 'success', { a: 1 }],
			['an empty message', 'success', ''],
			['a blank message', 'success', '  '],
			['a message over the limit', 'success', 'x'.repeat(TOAST_FLASH_MAX_LENGTH + 1)],
		])('%s', (_label, kind, message) => {
			expect(() => flash(kind as never, message as never)).not.toThrow();

			expect(sessionStorage.getItem(KEY)).toBeNull();
			expect(warn).toHaveBeenCalledTimes(1);
		});

		it('does not erase a flash that is already waiting', () => {
			flash('success', 'Waiting');
			flash('success', '');

			expect(stored()).toMatchObject({ message: 'Waiting' });
		});
	});

	describe('sessionStorage unavailable', () => {
		it('flash() does not throw when writing fails, and warns once with the reason', () => {
			vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('quota exceeded', 'QuotaExceededError');
			});

			expect(() => flash('success', 'Saved')).not.toThrow();
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]?.[0])).toContain('quota exceeded');
		});

		it('the host does not crash when reading fails, and warns once with the reason', async () => {
			vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
				throw new DOMException('access denied', 'SecurityError');
			});
			nextPage();
			await settleTimers();

			expect(screen.getByText('page content')).toBeInTheDocument();
			expect(screen.queryByRole('status')).toBeNull();
			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]?.[0])).toContain('access denied');
		});

		it('does not crash when the storage object itself throws on access', async () => {
			vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
				throw new DOMException('denied', 'SecurityError');
			});
			expect(() => flash('success', 'Saved')).not.toThrow();
			nextPage();
			await settleTimers();

			expect(screen.getByText('page content')).toBeInTheDocument();
			expect(warn).toHaveBeenCalledTimes(2);
		});

		it('drops the message rather than repeating it when it cannot be removed', async () => {
			flash('success', 'Saved');
			vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
				throw new DOMException('read only', 'InvalidStateError');
			});
			nextPage();
			await settleTimers();

			expect(screen.queryByRole('status')).toBeNull();
			expect(warn).toHaveBeenCalledTimes(1);
		});
	});

	describe('without a toast provider', () => {
		it('does not crash, warns once, and leaves the message for a host that can show it', async () => {
			flash('success', 'Saved');
			const bare = render(<ToastFlashHost />);
			await settleTimers();

			expect(warn).toHaveBeenCalledTimes(1);
			expect(String(warn.mock.calls[0]?.[0])).toContain('ToastProvider');
			expect(stored()).toMatchObject({ message: 'Saved' });

			bare.unmount();
			nextPage();
			await settleTimers();
			expect(screen.getByRole('status')).toHaveTextContent('Saved');
		});
	});
});
