import type { Meta, StoryObj } from '@storybook/react';
import type React from 'react';
import { ThemeScope } from '@wadeck-app/dsl-ui';
// violations-suppress: ts/no-deep-relative the package has no path alias, and the fork folder sits one level under src/components
import type { ResourceHistoryRun } from '../../types.js';
import { ResourceHistoryChart } from './ResourceHistoryChart.js';

// A fork with @upstream none: a visual of this domain only, not a dsl-ui candidate.
const meta: Meta<typeof ResourceHistoryChart> = {
	title: 'Orchestrator/ResourceHistoryChart',
	component: ResourceHistoryChart,
	parameters: { layout: 'centered' },
};
export default meta;
type Story = StoryObj<typeof ResourceHistoryChart>;

// One scope per story, none above it: a story that is dark must not sit inside a light scope as well.
const inLight = (Story: () => React.ReactElement) => (
	<ThemeScope theme="light" surface="page" className="p-4" style={{ width: 720 }}>
		<Story />
	</ThemeScope>
);
const inDark = (Story: () => React.ReactElement) => (
	<ThemeScope theme="dark" surface="page" className="p-4" style={{ width: 720 }}>
		<Story />
	</ThemeScope>
);

const run = (day: number, overrides: Partial<ResourceHistoryRun> = {}): ResourceHistoryRun => {
	const startedAt = new Date(Date.UTC(2026, 11, day, 9, 0, 0)).toISOString();
	return {
		startedAt,
		finishedAt: new Date(Date.parse(startedAt) + 60_000).toISOString(),
		durationMs: 60_000,
		exitCode: 0,
		peakCpuPct: 40 + day,
		peakRamMb: 200 + day * 5,
		avgCpuPct: 20 + day / 2,
		avgRamMb: 150 + day * 3,
		samples: 12,
		soft: null,
		hard: null,
		enforce: 'off',
		...overrides,
	};
};

const RUNS = Array.from({ length: 8 }, (_, i) => run(i + 1));
const LIMITS = { soft: { cpuPct: 60, ramMb: 300 }, hard: { cpuPct: 80, ramMb: 400 } };

export const Default: Story = {
	decorators: [inLight],
	args: { runs: RUNS },
};

export const Dark: Story = {
	decorators: [inDark],
	args: { runs: RUNS },
};

export const SingleRun: Story = {
	decorators: [inLight],
	args: { runs: [run(1)] },
};

export const WithLimits: Story = {
	decorators: [inLight],
	args: { runs: RUNS.map(r => ({ ...r, ...LIMITS, enforce: 'kill' as const })) },
};

export const LimitAddedMidHistory: Story = {
	decorators: [inLight],
	args: { runs: RUNS.map((r, i) => (i < 4 ? r : { ...r, ...LIMITS, enforce: 'warn' as const })) },
};

export const EndedByLimitAndKilled: Story = {
	decorators: [inLight],
	args: {
		runs: [
			run(1),
			run(2, { ...LIMITS, enforce: 'kill', peakCpuPct: 85, peakRamMb: 410, exitCode: null, endReason: 'resource-limit' }),
			run(3, { exitCode: null, endReason: 'timeout' }),
			run(4, { exitCode: null, endReason: 'manual-kill' }),
			run(5),
		],
	},
};

export const NotMeasured: Story = {
	decorators: [inLight],
	args: {
		runs: [
			run(1),
			run(2, { peakCpuPct: null, peakRamMb: null, avgCpuPct: null, avgRamMb: null, samples: 0 }),
			run(3),
		],
	},
};

export const ManyRuns: Story = {
	decorators: [inLight],
	args: { runs: Array.from({ length: 28 }, (_, i) => run(i + 1, i % 9 === 8 ? { exitCode: 1 } : {})) },
};
