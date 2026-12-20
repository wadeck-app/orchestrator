import type { Meta, StoryObj } from '@storybook/react';
import type React from 'react';
import { Text, ThemeScope } from '@wadeck-app/dsl-ui';
import { StatusDotRow, type StatusDot } from './StatusDotRow.js';

/**
 * @dsl-view-candidate status: incubating
 *
 * Proposed name in dsl-ui: StatusDotRow.
 */
const meta: Meta<typeof StatusDotRow> = {
	title: 'Status/StatusDotRow',
	component: StatusDotRow,
	parameters: { layout: 'centered' },
};
export default meta;
type Story = StoryObj<typeof StatusDotRow>;

// One scope per story, none above it: a story that is dark must not sit inside a light scope as well.
const inLight = (Story: () => React.ReactElement) => (
	<ThemeScope theme="light" surface="page" className="p-6">
		<Story />
	</ThemeScope>
);
const inDark = (Story: () => React.ReactElement) => (
	<ThemeScope theme="dark" surface="page" className="p-6">
		<Story />
	</ThemeScope>
);

const MIXED: StatusDot[] = [
	{ state: 'running', kind: 'active', label: 'Running' },
	{ state: 'success', kind: 'success' },
	{ state: 'failed', kind: 'danger' },
	{ state: 'killed', kind: 'warning' },
	{ state: 'skipped', kind: 'muted' },
	{ state: 'none', kind: 'empty' },
];

export const Default: Story = {
	decorators: [inLight],
	args: { dots: MIXED, tooltip: 'Last 6 runs, newest first' },
};

export const Dark: Story = {
	decorators: [inDark],
	args: { dots: MIXED, tooltip: 'Last 6 runs, newest first' },
};

export const NoDots: Story = {
	decorators: [inLight],
	args: { dots: [], tooltip: 'No run yet' },
};

export const AllSuccess: Story = {
	decorators: [inLight],
	args: {
		dots: Array.from({ length: 10 }, () => ({ state: 'success', kind: 'success' as const })),
		tooltip: '10 of 10 runs succeeded',
	},
};

export const AllFailed: Story = {
	decorators: [inLight],
	args: {
		dots: Array.from({ length: 10 }, () => ({ state: 'failed', kind: 'danger' as const })),
		tooltip: '10 of 10 runs failed',
	},
};

export const RunningOnly: Story = {
	decorators: [inLight],
	args: { dots: [{ state: 'running', kind: 'active', label: 'Running' }] },
};

export const WithoutTooltip: Story = {
	decorators: [inLight],
	render: args => (
		<div className="flex items-center gap-2">
			<Text size="sm" text="No tooltip:" />
			<StatusDotRow {...args} />
		</div>
	),
	args: { dots: MIXED },
};
