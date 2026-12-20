import type { Meta, StoryObj } from '@storybook/react';
import type React from 'react';
import { ThemeScope } from '@wadeck-app/dsl-ui';
import { RunTelemetryChart, type RunTelemetryData } from './RunTelemetryChart.js';

// A fork with @upstream none: a visual of this domain only, not a dsl-ui candidate.
const meta: Meta<typeof RunTelemetryChart> = {
	title: 'Orchestrator/RunTelemetryChart',
	component: RunTelemetryChart,
	parameters: { layout: 'centered' },
};
export default meta;
type Story = StoryObj<typeof RunTelemetryChart>;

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

const START = Date.parse('2026-12-20T09:00:00.000Z');
const at = (seconds: number): string => new Date(START + seconds * 1000).toISOString();
const sample = (seconds: number, cpuPct: number, ramMb: number) => ({ t: at(seconds), cpuPct, ramMb });

const SAMPLES = [
	sample(0, 5, 120), sample(10, 35, 180), sample(20, 60, 260), sample(30, 45, 300), sample(40, 70, 340), sample(50, 30, 310), sample(60, 10, 200),
];

const BASE: RunTelemetryData = {
	run: at(0),
	available: true,
	samples: SAMPLES,
	soft: null,
	hard: null,
	truncated: false,
	bucketSeconds: null,
	rawSamples: SAMPLES.length,
};

export const Running: Story = {
	decorators: [inLight],
	args: { data: BASE },
};

export const RunningDark: Story = {
	decorators: [inDark],
	args: { data: BASE },
};

export const SingleSample: Story = {
	decorators: [inLight],
	args: { data: { ...BASE, samples: [sample(0, 20, 150)], rawSamples: 1 } },
};

export const FinishedOk: Story = {
	decorators: [inLight],
	args: { data: { ...BASE, end: { t: at(62), exitCode: 0, durationMs: 62000, reason: null } } },
};

export const FinishedWithError: Story = {
	decorators: [inLight],
	args: { data: { ...BASE, end: { t: at(62), exitCode: 2, durationMs: 62000, reason: null } } },
};

export const WithSoftAndHardLimits: Story = {
	decorators: [inLight],
	args: {
		data: {
			...BASE,
			soft: { cpuPct: 55, ramMb: 280 },
			hard: { cpuPct: 90, ramMb: 400 },
			end: { t: at(62), exitCode: 0, durationMs: 62000, reason: null },
		},
	},
};

export const OneSideOfALimit: Story = {
	decorators: [inLight],
	args: { data: { ...BASE, soft: null, hard: { cpuPct: null, ramMb: 400 } } },
};

export const KilledByTheMonitor: Story = {
	decorators: [inLight],
	args: {
		data: {
			...BASE,
			samples: SAMPLES.slice(0, 5),
			rawSamples: 5,
			soft: { cpuPct: 55, ramMb: 280 },
			hard: { cpuPct: 65, ramMb: 400 },
			kill: { t: at(40), cpuPct: 70, ramMb: 340, consecutiveSamples: 3 },
			end: { t: at(41), exitCode: null, durationMs: 41000, reason: 'resource-limit' },
		},
	},
};

export const KilledDark: Story = {
	decorators: [inDark],
	args: {
		data: {
			...BASE,
			samples: SAMPLES.slice(0, 5),
			rawSamples: 5,
			hard: { cpuPct: 65, ramMb: 400 },
			kill: { t: at(40), cpuPct: 70, ramMb: 340, consecutiveSamples: 3 },
			end: { t: at(41), exitCode: null, durationMs: 41000, reason: 'resource-limit' },
		},
	},
};
