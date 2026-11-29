import type { Meta, StoryObj } from '@storybook/react';
import { ThemeScope } from '@wadeck-app/dsl-ui';
import { ThresholdValue } from './ThresholdValue.js';

/**
 * @dsl-view-candidate status: incubating
 */
const meta: Meta<typeof ThresholdValue> = {
	title: 'Display/ThresholdValue',
	component: ThresholdValue,
	parameters: { layout: 'fullscreen' },
	decorators: [
		Story => (
			<ThemeScope theme="light" surface="page" className="p-4">
				<Story />
			</ThemeScope>
		),
	],
};
export default meta;
type Story = StoryObj<typeof ThresholdValue>;

export const WithinLimit: Story = {
	args: { value: 34, limit: 80, format: n => `${n.toFixed(1)}%`, title: 'Limit is 80%' },
};

export const OverLimit: Story = {
	args: { value: 93.2, limit: 80, format: n => `${n.toFixed(1)}%`, title: 'Limit is 80%' },
};

export const TextWithOwnVerdict: Story = {
	args: { value: '1.2 GB', exceeded: true, title: 'Above the 1 GB allowance' },
};

export const CustomMarkerWords: Story = {
	args: { value: '412 ms', exceeded: true, label: 'slower than target' },
};

export const NoValue: Story = {
	args: { value: null, limit: 80 },
};

function Table() {
	return (
		<table className="text-sm">
			<thead>
				<tr className="text-left"><th className="pr-6">Item</th><th>Usage</th></tr>
			</thead>
			<tbody>
				<tr><td className="pr-6">First</td><td><ThresholdValue value={34} limit={80} format={n => `${n}%`} /></td></tr>
				<tr><td className="pr-6">Second</td><td><ThresholdValue value={93} limit={80} format={n => `${n}%`} /></td></tr>
				<tr><td className="pr-6">Third</td><td><ThresholdValue value={null} limit={80} /></td></tr>
			</tbody>
		</table>
	);
}

export const InATable: Story = {
	render: () => <Table />,
};

// The decorator above sets the light scope; this story nests its own dark one so the tokens resolve against it.
export const DarkInATable: Story = {
	render: () => (
		<ThemeScope theme="dark" surface="page" className="p-4">
			<Table />
		</ThemeScope>
	),
};

export const DarkOverLimit: Story = {
	render: () => (
		<ThemeScope theme="dark" surface="page" className="p-4">
			<ThresholdValue value={93.2} limit={80} format={n => `${n.toFixed(1)}%`} />
		</ThemeScope>
	),
};
