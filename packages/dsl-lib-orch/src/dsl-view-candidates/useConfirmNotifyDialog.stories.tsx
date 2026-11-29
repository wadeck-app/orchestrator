import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { ButtonAction, ThemeScope } from '@wadeck-app/dsl-ui';
import { useConfirmNotifyDialog } from './useConfirmNotifyDialog.js';

/**
 * @dsl-view-candidate status: incubating
 */
function Demo({ theme }: { theme: 'light' | 'dark' }) {
	const { confirm, notify, dialog } = useConfirmNotifyDialog();
	const [answer, setAnswer] = useState('Nothing asked yet.');

	const record = (label: string, pending: Promise<unknown>) => {
		setAnswer(`${label}: waiting`);
		void pending.then(value => setAnswer(`${label}: ${value === undefined ? 'dismissed' : value ? 'confirmed' : 'declined'}`));
	};

	return (
		<ThemeScope theme={theme} surface="page" className="min-h-[24rem] p-4">
			<div className="flex flex-wrap gap-2">
				<ButtonAction label="Plain question" onClick={() => record('Plain question', confirm('Delete this file?'))} />
				<ButtonAction
					label="Rich question"
					onClick={() =>
						record(
							'Rich question',
							confirm({
								title: 'Delete 3 files?',
								message: (
									<span>
										The files <strong>cannot</strong> be recovered.
									</span>
								),
								confirmLabel: 'Delete',
							})
						)
					}
				/>
				<ButtonAction
					label="Safe question"
					onClick={() => record('Safe question', confirm({ title: 'Save changes?', message: 'Your edits will be kept.', confirmLabel: 'Save', confirmVariant: 'primary' }))}
				/>
				<ButtonAction label="Notice" onClick={() => record('Notice', notify({ title: 'Upload failed', message: 'The file is too large.' }))} />
				<ButtonAction
					label="Question, then notice over it"
					onClick={() => {
						record('Question replaced by a notice', confirm('Delete this file?'));
						window.setTimeout(() => void notify({ title: 'Heads up', message: 'The question above was declined by this notice.' }), 1200);
					}}
				/>
			</div>
			<p role="status" className="mt-4 text-sm text-content">
				{answer}
			</p>
			{dialog}
		</ThemeScope>
	);
}

const meta: Meta<typeof Demo> = {
	title: 'Overlay/ConfirmNotifyDialog',
	component: Demo,
	parameters: { layout: 'fullscreen' },
};
export default meta;
type Story = StoryObj<typeof Demo>;

export const Light: Story = { args: { theme: 'light' } };
export const Dark: Story = { args: { theme: 'dark' } };
