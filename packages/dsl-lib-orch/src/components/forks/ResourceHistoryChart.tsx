import React from 'react';
import { ChartFrame, ChartHitArea, ChartLegend, ChartSvg, useChartHover, type ChartLegendEntry } from '@wadeck-app/dsl-ui';
// violations-suppress: ts/no-deep-relative the package has no path alias, and the fork folder sits one level under src/components
import type { ResourceHistoryRun } from '../../types.js';
import { LimitLine, PanelFrame, XAxisLabels } from './RunChartParts.js';
import {
  CHART_H, CHART_W, describeEndReason, flatPath, fmt, formatSpan, niceMax, panelTop, PANEL_GAP, PANEL_H, PLOT_LEFT, PLOT_TOP, plotWidth, yScale,
} from './runChartShared.js';

/**
 * @fork
 * @upstream none
 * @lacks one bar per run on a run-index axis with an average line over the bars, flat soft and hard limit lines stepping between runs, and one focusable hover column per run spanning both panels; Chart puts a bar on a category axis but draws no step line and no panel pair, ChartHoverBand lights a column but is not a focus stop, and TimeSeriesChart draws on a timestamp axis
 * @considered TimeSeriesChart, Chart, SparklineView
 */

/*
 * The picture and the words around it, apart from the component that fetches the data: nothing here touches
 * the network, so it is drawn from the daemon's answer alone. Same geometry, scales and parts as RunTelemetryChart
 * (runChartShared.ts, RunChartParts.tsx).
 */

/** Who ended the run: the monitor (red), a timeout or a person (grey), or nobody (the base tone). */
export type RunKind = 'resource-limit' | 'stopped' | 'normal';

export function runKind(run: ResourceHistoryRun): RunKind {
  if (run.endReason === 'resource-limit') {
    return 'resource-limit';
  }
  return run.endReason === 'timeout' || run.endReason === 'manual-kill' ? 'stopped' : 'normal';
}

/** Tailwind text colour of a bar; the bar draws in currentColor, so the palette stays the theme's. */
const KIND_TONE: Record<RunKind, string> = {
  'resource-limit': 'text-danger',
  stopped: 'text-muted',
  normal: 'text-primary',
};

/**
 * Index ranges of consecutive present values: [[0, 1], [3]] for [1, 2, null, 3]. A limit line is drawn per
 * range, so a run that had no limit leaves a gap instead of a line joining the runs around it.
 */
export function stepSegments(values: Array<number | null>): number[][] {
  const segments: number[][] = [];
  let current: number[] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
    } else {
      current.push(index);
    }
  });
  if (current.length > 0) {
    segments.push(current);
  }
  return segments;
}

/** The lines of a run's tooltip. */
export function describeRun(run: ResourceHistoryRun): string[] {
  const measured = (value: number | null, unit: string): string => (value === null ? 'not measured' : `${fmt(value)}${unit}`);
  return [
    // violations-suppress: ts/no-locale-date display-only time in a tooltip, locale acceptable
    new Date(run.startedAt).toLocaleString(),
    `Duration ${formatSpan(run.durationMs)}, ${run.exitCode === null ? 'no exit code' : `exit ${run.exitCode}`}, ${describeEndReason(run.endReason, 'finished on its own')}`,
    `Peak CPU ${measured(run.peakCpuPct, '%')}, Peak RAM ${measured(run.peakRamMb, ' MB')}`,
    `Average CPU ${measured(run.avgCpuPct, '%')}, Average RAM ${measured(run.avgRamMb, ' MB')}`,
    `Limits ${run.enforce === 'kill' ? 'enforced' : run.enforce === 'warn' ? 'reported only (warn)' : 'off'}`,
  ];
}

/** What a screen reader hears instead of the picture. `runs` is oldest first. */
export function summarizeHistory(runs: ResourceHistoryRun[]): string {
  const peaks = (pick: (r: ResourceHistoryRun) => number | null): number | null => {
    const values = runs.map(pick).filter((v): v is number => v !== null);
    return values.length === 0 ? null : Math.max(...values);
  };
  const cpu = peaks(r => r.peakCpuPct);
  const ram = peaks(r => r.peakRamMb);
  const killed = runs.filter(r => runKind(r) === 'resource-limit').length;
  return `Peak and average CPU and RAM of ${runs.length} runs, oldest to newest: `
    + `peak CPU ${cpu === null ? 'not measured' : `${fmt(cpu)}%`}, peak RAM ${ram === null ? 'not measured' : `${fmt(ram)} MB`}`
    + (killed > 0 ? `, ${killed} ended by the resource limit` : '') + '.';
}

const PLOT_W = plotWidth(16);

interface PanelSpec {
  title: string;
  peak: (r: ResourceHistoryRun) => number | null;
  avg: (r: ResourceHistoryRun) => number | null;
  soft: (r: ResourceHistoryRun) => number | null;
  hard: (r: ResourceHistoryRun) => number | null;
}

const PANELS: PanelSpec[] = [
  { title: 'CPU (%)', peak: r => r.peakCpuPct, avg: r => r.avgCpuPct, soft: r => r.soft?.cpuPct ?? null, hard: r => r.hard?.cpuPct ?? null },
  { title: 'RAM (MB)', peak: r => r.peakRamMb, avg: r => r.avgRamMb, soft: r => r.soft?.ramMb ?? null, hard: r => r.hard?.ramMb ?? null },
];

const LEGEND: ChartLegendEntry[] = [
  { text: 'Peak', color: 'var(--color-primary)', shape: 'bar' },
  { text: 'Average', color: 'var(--color-content)', shape: 'line' },
  { text: 'soft limit', color: 'var(--color-warning)', shape: 'line', dash: 'dashed' },
  { text: 'hard limit', color: 'var(--color-danger)', shape: 'line', dash: 'dashed' },
  { text: 'ended by the resource limit', color: 'var(--color-danger)', shape: 'bar' },
  { text: 'timeout or manual kill', color: 'var(--color-muted)', shape: 'bar' },
];

/** `runs` is oldest first: the axis is the run index. */
export function ResourceHistoryChart({ runs }: { runs: ResourceHistoryRun[] }): React.ReactElement {
  const hover = useChartHover();
  const band = PLOT_W / runs.length;
  const barW = Math.max(1, Math.min(band * 0.7, 24));
  const centre = (i: number): number => PLOT_LEFT + band * (i + 0.5);
  // About five labelled runs whatever the count, always including the first and the last.
  const labelStep = Math.max(1, Math.ceil(runs.length / 5));
  const labelled = runs.map((_, i) => i).filter(i => i % labelStep === 0 || i === runs.length - 1);

  return (
    <ChartFrame hover={hover} legend={<ChartLegend items={LEGEND} label="Legend" className="mt-2" />}>
      <ChartSvg viewBox={`0 0 ${CHART_W} ${CHART_H}`} className="w-full h-auto text-muted" label={summarizeHistory(runs)}>
        {PANELS.map((panel, index) => {
          const top = panelTop(index);
          const soft = runs.map(panel.soft);
          const hard = runs.map(panel.hard);
          const all = [...runs.map(panel.peak), ...runs.map(panel.avg), ...soft, ...hard].filter((v): v is number => v !== null);
          const yMax = niceMax(Math.max(0, ...all) * 1.05);
          const y = yScale(top, yMax);
          /* A limit holds for the whole band of its run, so the line is flat across the band and steps between runs. */
          const stepPath = (values: Array<number | null>): string => stepSegments(values).map(segment => segment.map((i, n) => {
            const left = PLOT_LEFT + band * i;
            const flat = flatPath(left, left + band, y(values[i]!));
            return n === 0 ? flat : flat.replace('M', 'L');
          }).join(' ')).join(' ');
          const avgSegments = stepSegments(runs.map(panel.avg));
          const avgPath = avgSegments.map(segment => segment.map((i, n) => `${n === 0 ? 'M' : 'L'}${centre(i).toFixed(1)},${y(panel.avg(runs[i]!)!).toFixed(1)}`).join(' ')).join(' ');
          return (
            <g key={panel.title}>
              <PanelFrame index={index} title={panel.title} yMax={yMax} y={y} plotW={PLOT_W} />
              {runs.map((run, i) => {
                const value = panel.peak(run);
                if (value === null) {
                  return null;
                }
                const kind = runKind(run);
                return (
                  <rect
                    key={run.startedAt}
                    data-testid={`bar-${index}-${i}`}
                    data-kind={kind}
                    className={KIND_TONE[kind]}
                    x={centre(i) - barW / 2}
                    y={y(value)}
                    width={barW}
                    height={top + PANEL_H - y(value)}
                    fill="currentColor"
                    fillOpacity={hover.hi === i ? 0.9 : 0.55}
                  />
                );
              })}
              {stepSegments(soft).length > 0 && <LimitLine kind="soft" testId={`soft-${index}`} d={stepPath(soft)} />}
              {stepSegments(hard).length > 0 && <LimitLine kind="hard" testId={`hard-${index}`} d={stepPath(hard)} />}
              {avgSegments.length > 0 && (
                <g className="text-content">
                  <path data-testid={`avg-${index}`} d={avgPath} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                  {runs.length <= 40 && runs.map((run, i) => (panel.avg(run) === null ? null : (
                    <circle key={run.startedAt} cx={centre(i)} cy={y(panel.avg(run)!)} r="2" fill="currentColor" />
                  )))}
                </g>
              )}
            </g>
          );
        })}
        <XAxisLabels plotW={PLOT_W} title="Runs, oldest to newest" labels={labelled.map(i => ({ x: centre(i), text: String(i + 1) }))} />
        {/* Over everything, so a hover or a focus lands on a run whatever is drawn under it; one per run, measured or not. */}
        {runs.map((run, i) => {
          const lines = describeRun(run);
          return (
            <g
              key={run.startedAt}
              data-testid={`hover-${i}`}
              aria-label={lines.join('. ')}
              {...hover.stop(i, lines)}
              // The pointer entering opens the tooltip at once, before its first move.
              onMouseEnter={hover.over(i, lines).onMouseMove}
            >
              <ChartHitArea x={PLOT_LEFT + band * i} y={PLOT_TOP} width={band} height={PANEL_H * 2 + PANEL_GAP} />
            </g>
          );
        })}
      </ChartSvg>
    </ChartFrame>
  );
}
