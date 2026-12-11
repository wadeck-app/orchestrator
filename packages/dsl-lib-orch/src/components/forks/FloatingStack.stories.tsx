import type { Meta, StoryObj } from '@storybook/react';
import type React from 'react';
import { useState } from 'react';
import { ButtonAction, Card, Notice, Text, ThemeScope } from '@wadeck-app/dsl-ui';
import { FloatingStack } from './FloatingStack.js';

/**
 * @dsl-view-candidate status: incubating
 *
 * Proposed name in dsl-ui: FloatingNoticeStack.
 */
const meta: Meta<typeof FloatingStack> = {
	title: 'Overlay/FloatingNoticeStack',
	component: FloatingStack,
	parameters: { layout: 'fullscreen' },
};
export default meta;
type Story = StoryObj<typeof FloatingStack>;

// One scope per story, none above it: a story that is dark must not sit inside a light scope as well.
const inLight = (Story: () => React.ReactElement) => (
	<ThemeScope theme="light" surface="page" className="min-h-screen p-4">
		<Text tone="muted" size="sm" text="The stack is pinned to a corner of the viewport, above this page." />
		<Story />
	</ThemeScope>
);
const inDark = (Story: () => React.ReactElement) => (
	<ThemeScope theme="dark" surface="page" className="min-h-screen p-4">
		<Text tone="muted" size="sm" text="The stack is pinned to a corner of the viewport, above this page." />
		<Story />
	</ThemeScope>
);

function Notices({ names, onDismiss }: { names: string[]; onDismiss?: (name: string) => void }) {
	return (
		<>
			{names.map(name => (
				<Card
					key={name}
					padding="sm"
					shadow
					header={<Text weight="medium" text={name} truncate />}
				>
					<Notice label={`${name} did not finish.`} variant="danger" />
					{onDismiss && <ButtonAction label="Dismiss" variant="secondary" size="xs" onClick={() => onDismiss(name)} />}
				</Card>
			))}
		</>
	);
}

export const Default: Story = {
	decorators: [inLight],
	args: { label: 'Failed runs', children: <Notices names={['Nightly export', 'Weekly report']} /> },
};

export const Dark: Story = {
	decorators: [inDark],
	args: { label: 'Failed runs', children: <Notices names={['Nightly export', 'Weekly report']} /> },
};

export const TopLeft: Story = {
	decorators: [inLight],
	args: { label: 'Failed runs', corner: 'top-left', children: <Notices names={['Nightly export']} /> },
};

export const BottomLeft: Story = {
	decorators: [inLight],
	args: { label: 'Failed runs', corner: 'bottom-left', children: <Notices names={['Nightly export']} /> },
};

export const TopRight: Story = {
	decorators: [inLight],
	args: { label: 'Failed runs', corner: 'top-right', children: <Notices names={['Nightly export']} /> },
};

// The region exists while empty, so a notice added later is announced; dismissing the last one leaves it empty again.
function Dismissable() {
	const [names, setNames] = useState(['Nightly export', 'Weekly report', 'Backup']);
	return (
		<FloatingStack label="Failed runs">
			<Notices names={names} onDismiss={name => setNames(list => list.filter(n => n !== name))} />
		</FloatingStack>
	);
}

export const DismissAndEmpty: Story = {
	decorators: [inLight],
	render: () => <Dismissable />,
};
