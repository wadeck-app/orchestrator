import type { Meta, StoryObj } from '@storybook/react';
import type React from 'react';
import { useState } from 'react';

import { TagsCombobox } from './TagsCombobox.js';

/**
 * @dsl-view-candidate status: incubating
 *
 * Proposed name in dsl-ui: FieldTagsAutocomplete.
 */
const meta: Meta<typeof TagsCombobox> = {
	title: 'Form/FieldTagsAutocomplete',
	component: TagsCombobox,
	parameters: { layout: 'centered' },
};
export default meta;
type Story = StoryObj<typeof TagsCombobox>;

// One entry per use of a tag: "backend" is used three times, "release" twice.
const SUGGESTIONS = ['backend', 'backend', 'backend', 'release', 'release', 'frontend', 'daily-retry', 'infra', 'on-call', 'experimental'];

function Controlled(args: React.ComponentProps<typeof TagsCombobox>) {
	const [value, setValue] = useState<string[]>(args.value ?? []);
	// The list opens downwards: leave it room inside the story.
	return (
		<div style={{ width: 380, minHeight: 340 }}>
			<TagsCombobox {...args} value={value} onChange={setValue} />
		</div>
	);
}

export const Default: Story = {
	render: args => <Controlled {...args} />,
	args: { label: 'Labels', description: 'Type to search; Enter keeps exactly what you typed.', suggestions: SUGGESTIONS, value: [], placeholder: 'backend, release' },
};

export const WithCounts: Story = {
	render: args => <Controlled {...args} />,
	args: { label: 'Labels', suggestions: SUGGESTIONS, value: ['infra'], countLabel: n => `${n} ${n === 1 ? 'item' : 'items'}`, placeholder: 'backend, release' },
};

export const NoSuggestions: Story = {
	render: args => <Controlled {...args} />,
	args: { label: 'Labels', description: 'Nothing to suggest: only the Create row shows.', suggestions: [], value: [], placeholder: 'type a label' },
};

export const FewRows: Story = {
	render: args => <Controlled {...args} />,
	args: { label: 'Labels', suggestions: SUGGESTIONS, value: [], maxSuggestions: 3 },
};

export const WithError: Story = {
	render: args => <Controlled {...args} />,
	args: { label: 'Labels', suggestions: SUGGESTIONS, value: ['backend'], required: true, error: 'At most one label is allowed here.', helpText: 'Comma separated.' },
};

export const Disabled: Story = {
	render: args => <Controlled {...args} />,
	args: { label: 'Labels', suggestions: SUGGESTIONS, value: ['backend', 'release'], disabled: true },
};

export const ManyChips: Story = {
	render: args => <Controlled {...args} />,
	args: { label: 'Labels', suggestions: SUGGESTIONS, value: ['backend', 'release', 'frontend', 'daily-retry', 'infra', 'on-call', 'experimental', 'a-rather-long-label-name'] },
};

// Every wording of the field comes from props: another language, or the words of the host application.
export const CustomWording: Story = {
	render: args => <Controlled {...args} />,
	args: {
		label: 'Topics',
		suggestions: SUGGESTIONS,
		value: ['infra'],
		removeLabel: t => `Drop topic ${t}`,
		listLabel: 'Matching topics',
		createLabel: t => `New topic: ${t}`,
		addLabel: t => `Use topic: ${t}`,
		countLabel: n => `${n} ${n === 1 ? 'use' : 'uses'}`,
	},
};
