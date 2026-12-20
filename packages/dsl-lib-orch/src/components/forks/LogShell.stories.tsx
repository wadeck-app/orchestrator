import type { Meta, StoryObj } from '@storybook/react';
import type React from 'react';
import { Text, ThemeScope } from '@wadeck-app/dsl-ui';
import { LogShell } from './LogShell.js';

/**
 * @dsl-view-candidate status: incubating
 *
 * Proposed name in dsl-ui: TerminalFrame.
 */
const meta: Meta<typeof LogShell> = {
	title: 'Log/TerminalFrame',
	component: LogShell,
	parameters: { layout: 'fullscreen' },
};
export default meta;
type Story = StoryObj<typeof LogShell>;

// One scope per story, none above it. The frame keeps its own dark palette in either app theme.
const inLight = (Story: () => React.ReactElement) => (
	<ThemeScope theme="light" surface="page" className="min-h-screen p-4">
		<Story />
	</ThemeScope>
);
const inDark = (Story: () => React.ReactElement) => (
	<ThemeScope theme="dark" surface="page" className="min-h-screen p-4">
		<Story />
	</ThemeScope>
);

const LINES = ['[09:00:01] job started', '[09:00:02] reading config', '[09:00:05] 3 files exported', '[09:00:06] done (exit 0)'];
const MANY_LINES = Array.from({ length: 200 }, (_, i) => `[09:00:${String(i % 60).padStart(2, '0')}] line ${i + 1}`);

const body = (lines: string[]) => (
	<div className="overflow-auto p-2">
		{lines.map(line => <Text key={line} text={line} size="sm" />)}
	</div>
);
const header = <span>Nightly export - run 2026-12-20 09:00</span>;

export const Capped: Story = {
	decorators: [inLight],
	args: { fill: false, wide: false, header, children: body(LINES) },
};

export const CappedDark: Story = {
	decorators: [inDark],
	args: { fill: false, wide: false, header, children: body(LINES) },
};

export const Wide: Story = {
	decorators: [inLight],
	args: { fill: false, wide: true, header, children: body(LINES) },
};

export const FillsViewport: Story = {
	decorators: [inLight],
	args: { fill: true, wide: false, header, children: body(MANY_LINES) },
};

export const FillsViewportWide: Story = {
	decorators: [inDark],
	args: { fill: true, wide: true, header, children: body(MANY_LINES) },
};

export const EmptyBody: Story = {
	decorators: [inLight],
	args: { fill: false, wide: false, header, children: body([]) },
};
