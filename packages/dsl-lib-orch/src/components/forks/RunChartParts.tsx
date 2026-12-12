import React from 'react';
import { ChartAxisText, ChartYGrid } from '@wadeck-app/dsl-ui';
import { fmt, LIMIT_STYLE, panelTop, PANEL_H, PLOT_LEFT, PLOTS_BOTTOM, type LimitKind } from './runChartShared.js';

/**
 * @fork
 * @upstream none
 * @lacks two stacked panels (CPU over RAM) sharing one x axis, and a soft or hard budget line drawn from a path with a label at its right edge; ChartYGrid draws a grid and its labels but no panel title, no frame and no limit line, and Chart and TimeSeriesChart draw one plot per chart
 * @considered TimeSeriesChart, Chart
 */

/** Title, border and 0 / max labels of panel `index`; the marks go on top of it. */
export function PanelFrame({ index, title, yMax, y, plotW }: {
  index: number;
  title: string;
  yMax: number;
  y: (value: number) => number;
  plotW: number;
}): React.ReactElement {
  const top = panelTop(index);
  return (
    <>
      <ChartAxisText x={PLOT_LEFT} y={top - 8} anchor="start">{title}</ChartAxisText>
      <rect x={PLOT_LEFT} y={top} width={plotW} height={PANEL_H} fill="none" stroke="currentColor" strokeOpacity="0.25" />
      <ChartYGrid ticks={[0, yMax]} y={y} x1={PLOT_LEFT} x2={PLOT_LEFT + plotW} labelX={PLOT_LEFT - 6} format={fmt} />
    </>
  );
}

/** A soft or hard limit: a dashed path named by `testId`, and, when `label` is given, its words at the right edge. */
export function LimitLine({ kind, testId, d, label }: {
  kind: LimitKind;
  testId: string;
  d: string;
  label?: { x: number; y: number; text: string };
}): React.ReactElement {
  const { tone, dash } = LIMIT_STYLE[kind];
  return (
    <g className={tone}>
      <path data-testid={testId} d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray={dash} />
      {label && <text x={label.x} y={label.y} fontSize="10" fill="currentColor">{label.text}</text>}
    </g>
  );
}

/** The labels under the second panel and the title of the axis. */
export function XAxisLabels({ labels, title, plotW }: {
  labels: Array<{ x: number; text: string }>;
  title: string;
  plotW: number;
}): React.ReactElement {
  return (
    <>
      {labels.map(label => <ChartAxisText key={label.x} x={label.x} y={PLOTS_BOTTOM + 14}>{label.text}</ChartAxisText>)}
      <ChartAxisText x={PLOT_LEFT + plotW / 2} y={PLOTS_BOTTOM + 28}>{title}</ChartAxisText>
    </>
  );
}
