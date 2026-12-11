import type { Meta, StoryObj } from '@storybook/react';
import type React from 'react';
import { useState } from 'react';

import { KeyValueRowsField, type KeyValueRow } from './KeyValueRowsField.js';

/**
 * @dsl-view-candidate status: incubating
 *
 * Proposed name in dsl-ui: FieldKeyValueList.
 */
const meta: Meta<typeof KeyValueRowsField> = {
	title: 'Form/FieldKeyValueList',
	component: KeyValueRowsField,
	parameters: { layout: 'centered' },
};
export default meta;
type Story = StoryObj<typeof KeyValueRowsField>;

function Controlled(args: React.ComponentProps<typeof KeyValueRowsField>) {
	const [rows, setRows] = useState<KeyValueRow[]>(args.rows);
	return (
		<div style={{ width: 460 }}>
			<KeyValueRowsField {...args} rows={rows} onChange={setRows} />
		</div>
	);
}

const HEADERS = {
	label: 'Request headers',
	description: 'Sent with every request.',
	keyLabel: 'Header name',
	valueLabel: 'Header value',
	keyPlaceholder: 'name',
	valuePlaceholder: 'value',
	removeLabel: (n: number) => `Remove header ${n}`,
	addLabel: 'Add header',
};

export const Default: Story = {
	render: args => <Controlled {...args} />,
	args: { ...HEADERS, rows: [{ key: 'Accept', value: 'application/json' }, { key: 'X-Trace', value: 'on' }] },
};

export const Empty: Story = {
	render: args => <Controlled {...args} />,
	args: { ...HEADERS, rows: [] },
};

export const NumericKeys: Story = {
	render: args => <Controlled {...args} />,
	args: {
		label: 'Messages by exit code',
		description: 'Shown when the program ends with that code.',
		keyLabel: 'Exit code',
		valueLabel: 'Message',
		keyPlaceholder: 'code',
		valuePlaceholder: 'message',
		keyType: 'number',
		removeLabel: n => `Remove message ${n}`,
		addLabel: 'Add message',
		rows: [{ key: '2', value: 'Configuration missing' }, { key: '137', value: 'Out of memory' }],
	},
};

export const Disabled: Story = {
	render: args => <Controlled {...args} />,
	args: { ...HEADERS, rows: [{ key: 'Accept', value: 'application/json' }], disabled: true },
};

export const LongValues: Story = {
	render: args => <Controlled {...args} />,
	args: {
		...HEADERS,
		rows: [{ key: 'Authorization', value: 'Bearer ' + 'abcdef0123456789'.repeat(6) }, { key: 'X-A-Very-Long-Header-Name-That-Overflows', value: 'x' }],
	},
};
