import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { ButtonAction, ThemeScope, ToastProvider } from '@wadeck-app/dsl-ui';
import { ToastFlashHost, flash, type ToastFlashKind } from './toastFlash.js';

/**
 * @dsl-view-candidate status: incubating
 *
 * "Reload" re-mounts the page part of the story, which is what a full page load does to the app: the host on the new page shows
 * the message that `flash` parked, once.
 */
function Demo({ theme, kind, message }: { theme: 'light' | 'dark'; kind: ToastFlashKind; message: string }) {
	const [page, setPage] = useState(1);
	return (
		<ThemeScope theme={theme} surface="page" className="min-h-[16rem] p-4">
			<ToastProvider key={page}>
				<ToastFlashHost />
				<p className="text-sm text-content">Page load number {page}.</p>
				<div className="mt-2 flex gap-2">
					<ButtonAction
						label={`Flash a ${kind} message, then reload`}
						onClick={() => {
							flash(kind, message);
							setPage(n => n + 1);
						}}
					/>
					<ButtonAction label="Reload without flash" variant="secondary" onClick={() => setPage(n => n + 1)} />
				</div>
			</ToastProvider>
		</ThemeScope>
	);
}

const meta: Meta<typeof Demo> = {
	title: 'Overlay/ToastFlash',
	component: Demo,
	parameters: { layout: 'fullscreen' },
	args: { theme: 'light', kind: 'success', message: 'Settings saved' },
};
export default meta;
type Story = StoryObj<typeof Demo>;

export const Success: Story = {};
export const ErrorMessage: Story = { args: { kind: 'error', message: 'The change could not be saved' } };
export const Info: Story = { args: { kind: 'info', message: 'You were signed out' } };
export const DarkSuccess: Story = { args: { theme: 'dark' } };
// Rendered as text: the tags below must appear literally in the toast.
export const MarkupIsText: Story = { args: { message: '<b>bold</b> <img src=x onerror=alert(1)>' } };
