import type { Meta, StoryObj } from '@storybook/react';
import type React from 'react';
import { ChartSvg, ThemeScope } from '@wadeck-app/dsl-ui';
import { LimitLine, PanelFrame, XAxisLabels } from './RunChartParts.js';
import { CHART_H, CHART_W, flatPath, panelTop, PLOT_LEFT, plotWidth, yScale } from './runChartShared.js';

// A fork with @upstream none: a visual of this domain only, not a dsl-ui candidate.
const meta: Meta = {
	title: 'Orchestrator/RunChartParts',
	parameters: { layout: 'centered' },
};
export default meta;
type Story = StoryObj;

// One scope per story, none above it: a story that is dark must not sit inside a light scope as well.
const inLight = (Story: () => React.ReactElement) => (
	<ThemeScope theme="light" surface="page" className="p-4" style={{ width: 640 }}>
		<Story />
	</ThemeScope>
);
const inDark = (Story: () => React.ReactElement) => (
	<ThemeScope theme="dark" surface="page" className="p-4" style={{ width: 640 }}>
		<Story />
	</ThemeScope>
);

const PLOT_W = plotWidth(84);
const Y_MAX = 100;

function Parts({ soft, hard, label }: { soft?: boolean; hard?: boolean; label?: boolean }) {
	const y = yScale(panelTop(0), Y_MAX);
	return (
		<ChartSvg viewBox={`0 0 ${CHART_W} ${CHART_H}`} className="w-full h-auto text-muted" label="Parts of a two-panel run chart">
			<PanelFrame index={0} title="CPU (%)" yMax={Y_MAX} y={y} plotW={PLOT_W} />
			<PanelFrame index={1} title="RAM (MB)" yMax={Y_MAX} y={yScale(panelTop(1), Y_MAX)} plotW={PLOT_W} />
			{soft && (
				<LimitLine
					kind="soft"
					testId="soft-0"
					d={flatPath(PLOT_LEFT, PLOT_LEFT + PLOT_W, y(60))}
					label={label ? { x: PLOT_LEFT + PLOT_W + 4, y: y(60) + 3, text: 'soft 60%' } : undefined}
				/>
			)}
			{hard && (
				<LimitLine
					kind="hard"
					testId="hard-0"
					d={flatPath(PLOT_LEFT, PLOT_LEFT + PLOT_W, y(90))}
					label={label ? { x: PLOT_LEFT + PLOT_W + 4, y: y(90) + 3, text: 'hard 90%' } : undefined}
				/>
			)}
			<XAxisLabels
				plotW={PLOT_W}
				title="Elapsed time since the run started"
				labels={[0, 0.5, 1].map(frac => ({ x: PLOT_LEFT + frac * PLOT_W, text: `${Math.round(frac * 60)}s` }))}
			/>
		</ChartSvg>
	);
}

export const FramesOnly: Story = {
	decorators: [inLight],
	render: () => <Parts />,
};

export const FramesOnlyDark: Story = {
	decorators: [inDark],
	render: () => <Parts />,
};

export const SoftLimit: Story = {
	decorators: [inLight],
	render: () => <Parts soft />,
};

export const HardLimit: Story = {
	decorators: [inLight],
	render: () => <Parts hard />,
};

export const LimitsWithLabels: Story = {
	decorators: [inLight],
	render: () => <Parts soft hard label />,
};

export const LimitsWithLabelsDark: Story = {
	decorators: [inDark],
	render: () => <Parts soft hard label />,
};
