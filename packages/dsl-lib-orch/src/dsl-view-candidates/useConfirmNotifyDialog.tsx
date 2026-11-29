import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, DialogButton } from '@wadeck-app/dsl-ui';
import { devWarn, devWarnOnce } from './devWarn.js';

/**
 * @dsl-view-candidate status: incubating
 *
 * Extension of dsl-ui's `useConfirmDialog`: the same promise API, plus rich messages and a one-button notice, behind ONE
 * `dialog` element so a question and a notice can never be on screen together.
 *
 *     const { confirm, notify, dialog } = useConfirmNotifyDialog();
 *     if (await confirm('Delete this file?')) { ... }
 *     if (await confirm({ title: 'Delete 3 files?', message: <b>No undo.</b>, confirmLabel: 'Delete' })) { ... }
 *     await notify({ title: 'Upload failed', message: 'The file is too large.' });
 *     return <>{content}{dialog}</>;
 *
 * Contract:
 * - `confirm` resolves true on the confirming button, false on Cancel, Escape, the overlay, the header close button, a newer
 *   `confirm`/`notify` call, an unmount, or an unusable argument (see below). It never rejects.
 * - `notify` resolves once the notice is dismissed (any way), is replaced, or the host unmounts.
 * - A second call while one is open settles the first (confirm: false, notice: resolved) and takes the dialog over.
 * - Buttons are dsl-ui `DialogButton`s: they close the dialog themselves.
 * - The initial focus goes to the message (not to a button), so Enter or Space cannot confirm by reflex. Tab reaches the
 *   buttons; focus goes back to the previously focused element when the dialog closes (dsl-ui `Dialog`).
 * - The dialog is dsl-ui's `Dialog`: `role="dialog"` with `aria-modal`, named by its title. It is NOT an `alertdialog`
 *   (dsl-ui `Dialog` has no such mode), and `aria-describedby` is not set for the same reason.
 * - An unusable `message` (empty, null, an object that is not an element) or a non-string title/label degrades with one
 *   dev warning: a bad message makes `confirm` answer false without showing anything (never ask a question nobody can
 *   read), a bad label or title falls back to its default.
 *
 * `message` accepts a string, a number, a React element, or an array of those.
 */
export interface UseConfirmNotifyDialogOptions {
	/** Title of a confirmation that gives none. @default 'Please confirm' */
	title?: string;
	/** @default 'Confirm' */
	confirmLabel?: string;
	/** @default 'danger' (the usual confirmed action is a deletion) */
	confirmVariant?: 'danger' | 'primary';
	/** @default 'Cancel' */
	cancelLabel?: string;
	/** Label of the notice's only button. @default 'OK' */
	dismissLabel?: string;
}

export interface ConfirmOptions {
	title?: string;
	message: React.ReactNode;
	confirmLabel?: string;
	confirmVariant?: 'danger' | 'primary';
}

export interface NotifyOptions {
	title: string;
	message: React.ReactNode;
	/** @default the hook's `dismissLabel` ('OK') */
	dismissLabel?: string;
}

export interface UseConfirmNotifyDialog {
	confirm: (input: string | ConfirmOptions) => Promise<boolean>;
	notify: (options: NotifyOptions) => Promise<void>;
	/** Render once, anywhere in the host. Always an element: it renders nothing while no question or notice is open. */
	dialog: React.ReactElement;
}

interface Pending {
	id: number;
	kind: 'confirm' | 'notify';
	title: string;
	message: React.ReactNode;
	confirmLabel: string;
	confirmVariant: 'danger' | 'primary';
	dismissLabel: string;
	/** For a notice the value is ignored. */
	resolve: (yes: boolean) => void;
}

const FALLBACK_NOTICE_TITLE = 'Notice';
const DEFAULT_CANCEL_LABEL = 'Cancel';

function isRenderable(message: unknown, top = true): boolean {
	if (typeof message === 'string') {
		return !top || message.trim() !== '';
	}
	if (typeof message === 'number' || React.isValidElement(message)) {
		return true;
	}
	if (Array.isArray(message)) {
		return message.length > 0 && message.every(item => item == null || typeof item === 'boolean' || isRenderable(item, false));
	}
	return false;
}

function typeName(value: unknown): string {
	return value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
}

function isText(value: unknown): value is string {
	return typeof value === 'string' && value.trim() !== '';
}

function messageProblem(message: unknown): string {
	return `message is ${message === '' ? 'an empty string' : typeName(message)}, expected a non-empty string, a number or a React element`;
}

export function useConfirmNotifyDialog(options: UseConfirmNotifyDialogOptions = {}): UseConfirmNotifyDialog {
	const {
		title: defaultTitle = 'Please confirm',
		confirmLabel: defaultConfirmLabel = 'Confirm',
		confirmVariant: defaultConfirmVariant = 'danger',
		cancelLabel: givenCancelLabel = DEFAULT_CANCEL_LABEL,
		dismissLabel: defaultDismissLabel = 'OK',
	} = options;
	if (!isText(givenCancelLabel)) {
		devWarnOnce(() => `[useConfirmNotifyDialog] cancelLabel is ${givenCancelLabel === '' ? 'an empty string' : typeName(givenCancelLabel)}, expected non-empty text; using "${DEFAULT_CANCEL_LABEL}".`);
	}
	const cancelLabel = isText(givenCancelLabel) ? givenCancelLabel : DEFAULT_CANCEL_LABEL;
	const [pending, setPending] = useState<Pending | null>(null);
	const pendingRef = useRef<Pending | null>(null);
	const nextId = useRef(0);
	// True between an unmount and the next mount (StrictMode re-runs the effect): a call in that window can never be answered.
	const gone = useRef(false);
	const messageRef = useRef<HTMLDivElement>(null);

	const settle = useCallback((target: Pending, yes: boolean) => {
		// Idempotent: only the request on screen can be settled, so a second click or a late close never answers a newer one.
		// (DialogButton's own busy guard already covers the double click; this is the second line, no test can tell them apart.)
		if (pendingRef.current !== target) {
			return;
		}
		pendingRef.current = null;
		setPending(null);
		target.resolve(yes);
	}, []);

	const show = useCallback((next: Pending) => {
		const previous = pendingRef.current;
		pendingRef.current = next;
		setPending(next);
		previous?.resolve(false);
	}, []);

	const confirm = useCallback(
		(input: string | ConfirmOptions): Promise<boolean> => {
			const isObject = typeof input === 'object' && input !== null && !Array.isArray(input);
			const source: Partial<ConfirmOptions> = typeof input === 'string' ? { message: input } : isObject ? input : {};
			const problems: string[] = [];
			if (typeof input !== 'string' && !isObject) {
				problems.push(`the argument is ${typeName(input)}, expected a string or { message }`);
			}
			const messageOk = isRenderable(source.message);
			if (!messageOk && problems.length === 0) {
				problems.push(messageProblem(source.message));
			}
			if (source.title !== undefined && !isText(source.title)) {
				problems.push(`title is ${typeName(source.title)}, using "${defaultTitle}"`);
			}
			if (source.confirmLabel !== undefined && !isText(source.confirmLabel)) {
				problems.push(`confirmLabel is ${typeName(source.confirmLabel)}, using "${defaultConfirmLabel}"`);
			}
			const variantOk = source.confirmVariant === 'danger' || source.confirmVariant === 'primary';
			if (source.confirmVariant !== undefined && !variantOk) {
				problems.push(`confirmVariant is ${JSON.stringify(source.confirmVariant) ?? typeName(source.confirmVariant)}, using "${defaultConfirmVariant}"`);
			}
			if (problems.length > 0) {
				devWarn(() => `[useConfirmNotifyDialog] confirm(): ${problems.join('; ')}.${messageOk ? '' : ' Answering false without asking.'}`);
			}
			if (!messageOk || gone.current) {
				return Promise.resolve(false);
			}
			return new Promise<boolean>(resolve => {
				show({
					id: ++nextId.current,
					kind: 'confirm',
					title: isText(source.title) ? source.title : defaultTitle,
					message: source.message,
					confirmLabel: isText(source.confirmLabel) ? source.confirmLabel : defaultConfirmLabel,
					confirmVariant: variantOk ? (source.confirmVariant as 'danger' | 'primary') : defaultConfirmVariant,
					dismissLabel: defaultDismissLabel,
					resolve,
				});
			});
		},
		[defaultTitle, defaultConfirmLabel, defaultConfirmVariant, defaultDismissLabel, show]
	);

	const notify = useCallback(
		(input: NotifyOptions): Promise<void> => {
			const isObject = typeof input === 'object' && input !== null && !Array.isArray(input);
			const source: Partial<NotifyOptions> = isObject ? input : {};
			const problems: string[] = [];
			if (!isObject) {
				problems.push(`the argument is ${typeName(input)}, expected { title, message }`);
			}
			const messageOk = isRenderable(source.message);
			if (!messageOk && problems.length === 0) {
				problems.push(messageProblem(source.message));
			}
			if (isObject && !isText(source.title)) {
				problems.push(`title is ${source.title === undefined ? 'missing' : typeName(source.title)}, using "${FALLBACK_NOTICE_TITLE}"`);
			}
			if (source.dismissLabel !== undefined && !isText(source.dismissLabel)) {
				problems.push(`dismissLabel is ${typeName(source.dismissLabel)}, using "${defaultDismissLabel}"`);
			}
			if (problems.length > 0) {
				devWarn(() => `[useConfirmNotifyDialog] notify(): ${problems.join('; ')}.${messageOk ? '' : ' Nothing shown.'}`);
			}
			if (!messageOk || gone.current) {
				return Promise.resolve();
			}
			return new Promise<void>(resolve => {
				show({
					id: ++nextId.current,
					kind: 'notify',
					title: isText(source.title) ? source.title : FALLBACK_NOTICE_TITLE,
					message: source.message,
					confirmLabel: defaultConfirmLabel,
					confirmVariant: defaultConfirmVariant,
					dismissLabel: isText(source.dismissLabel) ? source.dismissLabel : defaultDismissLabel,
					resolve: () => resolve(),
				});
			});
		},
		[defaultConfirmLabel, defaultConfirmVariant, defaultDismissLabel, show]
	);

	// A question must not stay unanswered when the host unmounts: whatever awaits it would never continue.
	useEffect(() => {
		gone.current = false;
		return () => {
			gone.current = true;
			const current = pendingRef.current;
			pendingRef.current = null;
			current?.resolve(false);
		};
	}, []);

	// Also when a second call replaces the first: the dsl-ui Dialog only places the focus when it opens, and the buttons it was on are replaced.
	const pendingId = pending?.id;
	useEffect(() => {
		if (pendingId === undefined) {
			return;
		}
		const frame = requestAnimationFrame(() => messageRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [pendingId]);

	const dialog = (
		<Dialog
			open={pending !== null}
			size="sm"
			title={pending?.title ?? ''}
			onOpenChange={open => {
				// Escape, the overlay, the header button and a DialogButton without action all end here.
				const current = pendingRef.current;
				if (!open && current) {
					settle(current, false);
				}
			}}
			actions={
				pending === null ? undefined : pending.kind === 'confirm' ? (
					<React.Fragment key={pending.id}>
						<DialogButton label={cancelLabel} variant="secondary" />
						<DialogButton
							label={pending.confirmLabel}
							variant={pending.confirmVariant}
							action="confirm"
							onAction={() => {
								settle(pending, true);
								// false: the dialog is already gone. Letting DialogButton close it afterwards would run after the awaiting code
								// continued, and could settle a question that code asked next.
								return false;
							}}
						/>
					</React.Fragment>
				) : (
					<DialogButton key={pending.id} label={pending.dismissLabel} variant="secondary" />
				)
			}
		>
			{/* tabIndex -1: a programmatic focus target (dsl-ui Dialog honours data-autofocus on it), not a tab stop. */}
			<div ref={messageRef} data-autofocus tabIndex={-1} className="text-sm text-muted focus:outline-none">
				{pending?.message}
			</div>
		</Dialog>
	);

	return { confirm, notify, dialog };
}
