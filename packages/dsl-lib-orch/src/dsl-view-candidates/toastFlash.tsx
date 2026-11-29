import { useContext, useEffect, useRef } from 'react';
import { ToastContext } from '@wadeck-app/dsl-ui';
import { devWarn } from './devWarn.js';

/**
 * @dsl-view-candidate status: incubating
 *
 * A toast that survives a full page load: the "flash message" pattern. A full navigation (`window.location.href = ...`, a form
 * post, a reload) destroys React state and every toast in it, so a "saved" toast raised just before it is never seen.
 * `flash` parks ONE message in `sessionStorage`; the next page that mounts `ToastFlashHost` (or `useToastFlash`) shows it
 * through dsl-ui's toast and removes it, so it is shown once.
 *
 *     flash('success', 'Settings saved');          // before the navigation
 *     window.location.assign('/settings');
 *
 *     <ToastProvider><ToastFlashHost />{children}</ToastProvider>   // on every page that may be the target
 *
 * Contract:
 * - One slot per storage key: a second `flash` replaces the first. The key is a prop (`storageKey`) with a namespaced default,
 *   so two features, or two apps on one origin, do not collide. `flash` and the host must use the same key.
 * - Plain text only: the message is rendered as a text node by the toast, never as HTML.
 * - A message older than `maxAgeMs` (default 10 s) is dropped without being shown: a flash that was not followed by a
 *   navigation must not be announced minutes later on an unrelated page. This is a normal outcome, so it is silent.
 * - Read once, on mount: the slot is emptied whatever it contained, so a bad value cannot come back on every page.
 * - Odd input degrades with one dev warning and is dropped, never thrown: a value that is not JSON, not an object, of an
 *   unknown kind, with a missing or non-string message, an empty or longer than {@link TOAST_FLASH_MAX_LENGTH} message, or an
 *   oversized raw value. A bad argument to `flash` stores nothing.
 * - `sessionStorage` unavailable (disabled, sandboxed iframe, quota): one dev warning, no crash. The navigation still happens;
 *   only the message is lost.
 * - The toast is raised on the next tick after the host mounts (not synchronously): dsl-ui's provider clears its toast timers when
 *   StrictMode simulates an unmount, which would leave a success/info toast on screen for good. A host unmounted within that tick
 *   shows nothing, and the message, already consumed, is gone.
 * - Needs a toast provider above the host. Without one the host warns once and leaves the slot untouched, so a later host
 *   inside a provider can still show it (until it expires).
 */
export type ToastFlashKind = 'success' | 'error' | 'info';

/** Storage key used when none is given. */
export const DEFAULT_TOAST_FLASH_KEY = 'dsl-ui.toast.flash';
/** Longest message, in characters; longer ones are refused by `flash` and dropped on reading. */
export const TOAST_FLASH_MAX_LENGTH = 500;
/** How long a flash stays showable, in milliseconds. */
export const DEFAULT_TOAST_FLASH_MAX_AGE_MS = 10_000;

const KINDS: readonly string[] = ['success', 'error', 'info'];
// JSON overhead (kind, timestamp, quotes) plus the worst case of every message character escaped as a 6-character \uXXXX sequence.
const MAX_RAW_LENGTH = TOAST_FLASH_MAX_LENGTH * 6 + 100;

export interface ToastFlashStorageOptions {
	/** @default 'dsl-ui.toast.flash' */
	storageKey?: string;
}

export interface UseToastFlashOptions extends ToastFlashStorageOptions {
	/** Older flashes are dropped unseen. Must be a finite number >= 0. @default 10000 */
	maxAgeMs?: number;
}

function typeName(value: unknown): string {
	return value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
}

/** "SecurityError: access denied": the error's name and message, whatever was thrown. */
function reasonOf(thrown: unknown): string {
	return String(thrown);
}

function resolveKey(storageKey: unknown, where: string): string {
	if (storageKey === undefined) {
		return DEFAULT_TOAST_FLASH_KEY;
	}
	if (typeof storageKey !== 'string' || storageKey.trim() === '') {
		devWarn(() => `[toastFlash] ${where}: storageKey is ${storageKey === '' ? 'an empty string' : typeName(storageKey)}, using "${DEFAULT_TOAST_FLASH_KEY}".`);
		return DEFAULT_TOAST_FLASH_KEY;
	}
	return storageKey;
}

/**
 * Stores one message to be shown by the next mounted {@link ToastFlashHost}. Never throws.
 * @param kind which toast: 'success', 'error' or 'info'
 * @param message plain text, 1 to {@link TOAST_FLASH_MAX_LENGTH} characters
 */
export function flash(kind: ToastFlashKind, message: string, options: ToastFlashStorageOptions = {}): void {
	if (!KINDS.includes(kind)) {
		devWarn(() => `[toastFlash] flash(): kind is ${typeof kind === 'string' ? `"${kind}"` : typeName(kind)}, expected "success", "error" or "info". Nothing stored.`);
		return;
	}
	if (typeof message !== 'string' || message.trim() === '') {
		devWarn(() => `[toastFlash] flash(): message is ${message === '' ? 'an empty string' : typeName(message)}, expected a non-empty string. Nothing stored.`);
		return;
	}
	if (message.length > TOAST_FLASH_MAX_LENGTH) {
		devWarn(() => `[toastFlash] flash(): message is ${message.length} characters, the limit is ${TOAST_FLASH_MAX_LENGTH}. Nothing stored.`);
		return;
	}
	const key = resolveKey(options?.storageKey, 'flash()');
	try {
		sessionStorage.setItem(key, JSON.stringify({ kind, message, at: Date.now() }));
	} catch (error) {
		devWarn(() => `[toastFlash] flash(): sessionStorage is not usable (${reasonOf(error)}). The message "${message.slice(0, 40)}" will not be shown after the navigation.`);
	}
}

function parse(raw: string, key: string, maxAgeMs: number): { kind: ToastFlashKind; message: string } | null {
	if (raw.length > MAX_RAW_LENGTH) {
		devWarn(() => `[toastFlash] "${key}" holds ${raw.length} characters, over the ${MAX_RAW_LENGTH} a valid flash can take. Dropped.`);
		return null;
	}
	let value: unknown;
	try {
		value = JSON.parse(raw);
	} catch {
		devWarn(() => `[toastFlash] "${key}" is not valid JSON. Dropped.`);
		return null;
	}
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		devWarn(() => `[toastFlash] "${key}" holds ${typeName(value)}, expected { kind, message, at }. Dropped.`);
		return null;
	}
	const { kind, message, at }: { kind?: unknown; message?: unknown; at?: unknown } = value;
	if (typeof kind !== 'string' || !KINDS.includes(kind)) {
		devWarn(() => `[toastFlash] "${key}" has kind ${typeof kind === 'string' ? `"${kind}"` : typeName(kind)}, expected "success", "error" or "info". Dropped.`);
		return null;
	}
	if (typeof message !== 'string' || message.trim() === '') {
		devWarn(() => `[toastFlash] "${key}" has message ${message === '' ? 'an empty string' : typeName(message)}, expected a non-empty string. Dropped.`);
		return null;
	}
	if (message.length > TOAST_FLASH_MAX_LENGTH) {
		devWarn(() => `[toastFlash] "${key}" has a message of ${message.length} characters, the limit is ${TOAST_FLASH_MAX_LENGTH}. Dropped.`);
		return null;
	}
	if (typeof at !== 'number' || !Number.isFinite(at)) {
		devWarn(() => `[toastFlash] "${key}" has timestamp ${typeName(at)}, expected a number. Dropped.`);
		return null;
	}
	// Expired: the normal outcome of a flash that no navigation followed, silent on purpose.
	return Date.now() - at <= maxAgeMs ? { kind: kind as ToastFlashKind, message } : null;
}

/** Reads the slot and empties it, in that order and whatever it held. Null when there is nothing (valid) to show. */
function consume(key: string, maxAgeMs: number): { kind: ToastFlashKind; message: string } | null {
	let raw: string | null;
	try {
		raw = sessionStorage.getItem(key);
		if (raw !== null) {
			// Emptied before anything is shown: if this fails, showing it would repeat on every page, so it is dropped instead.
			sessionStorage.removeItem(key);
		}
	} catch (error) {
		devWarn(() => `[toastFlash] sessionStorage is not usable (${reasonOf(error)}): a flash message, if any, cannot be shown.`);
		return null;
	}
	if (raw === null) {
		return null;
	}
	return parse(raw, key, maxAgeMs);
}

/**
 * Shows the pending flash message, if any, once, when the calling component mounts. Must be called below a toast provider.
 * See {@link ToastFlashHost} for the component form.
 */
export function useToastFlash(options: UseToastFlashOptions = {}): void {
	const toast = useContext(ToastContext);
	// Read once, on mount: a changed option or a rebuilt toast object must never announce anything again.
	const latest = useRef({ toast, options });
	latest.current = { toast, options };

	// The slot is read once and the verdict kept here: under StrictMode the effect runs twice and the second run must neither
	// read an emptied slot nor show a second toast.
	const shown = useRef(false);
	const found = useRef<{ kind: ToastFlashKind; message: string } | null | undefined>(undefined);

	useEffect(() => {
		const { toast: current, options: given } = latest.current;
		if (!current) {
			devWarn('[toastFlash] No toast provider above ToastFlashHost / useToastFlash: nothing shown, the stored message is left untouched. Render it inside <ToastProvider>.');
			return;
		}
		if (found.current === undefined) {
			const key = resolveKey(given?.storageKey, 'useToastFlash()');
			let maxAgeMs = DEFAULT_TOAST_FLASH_MAX_AGE_MS;
			if (given?.maxAgeMs !== undefined) {
				if (typeof given.maxAgeMs === 'number' && Number.isFinite(given.maxAgeMs) && given.maxAgeMs >= 0) {
					maxAgeMs = given.maxAgeMs;
				} else {
					devWarn(() => `[toastFlash] useToastFlash(): maxAgeMs is ${typeof given.maxAgeMs === 'number' ? given.maxAgeMs : typeName(given.maxAgeMs)}, expected a finite number >= 0. Using ${DEFAULT_TOAST_FLASH_MAX_AGE_MS}.`);
				}
			}
			found.current = consume(key, maxAgeMs);
		}
		const message = found.current;
		if (!message || shown.current) {
			return;
		}
		// Deferred to a timer that the cleanup cancels. dsl-ui's ToastProvider clears every toast timer when its own effect is
		// cleaned up, which StrictMode does right after the first mount and never re-arms: a toast raised synchronously from
		// this effect would stay on screen for good. The simulated remount schedules it again, so it is raised once, after.
		const id = setTimeout(() => {
			shown.current = true;
			current[message.kind](message.message);
		}, 0);
		return () => clearTimeout(id);
	}, []);
}

/** Renders nothing: mounts {@link useToastFlash}. Put it once below the toast provider of every page that may follow a navigation. */
export function ToastFlashHost(props: UseToastFlashOptions): null {
	useToastFlash(props);
	return null;
}
