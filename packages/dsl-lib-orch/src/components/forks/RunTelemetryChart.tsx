import React from 'react';
import { ChartSvg } from '@wadeck-app/dsl-ui';
import { LimitLine, PanelFrame, XAxisLabels } from './RunChartParts.js';
import {
  AXIS_H, CHART_H, CHART_W, describeEndReason, flatPath, fmt, formatSpan, niceMax, panelTop, PANEL_H, PLOT_LEFT, PLOT_TOP, PLOTS_BOTTOM, plotWidth, yScale,
} from './runChartShared.js';

export { formatSpan, niceMax };

/**
 * @fork
 * @upstream none
 * @lacks one run drawn as a line per resource on an elapsed-time axis, with soft and hard budget lines labelled at the right edge, a kill marker and an end marker; TimeSeriesChart has a timestamp axis and no marker line, no end label and no right-edge labels, and Chart draws categories
 * @considered TimeSeriesChart, Chart, SparklineView
 */

/*
 * The picture and the words around it, apart from the component that fetches the data: nothing here
 * touches the network, so it is drawn from a payload alone.
 */
/** A side is null when nothing defines it: an absolute ceiling for the other resource only, and no baseline yet. */
interface Threshold {
  cpuPct: number | null;
  ramMb: number | null;
}

/** The payload of GET /api/jobs/:jobId/telemetry; see orchestrator-cli/src/run-telemetry.ts. */
export interface RunTelemetryData {
  run: string | null;
  available: boolean;
  reason?: string;
  samples: Array<{ t: string; cpuPct: number; ramMb: number }>;
  soft: Threshold | null;
  hard: Threshold | null;
  kill?: { t: string; cpuPct: number; ramMb: number; consecutiveSamples: number };
  end?: { t: string; exitCode: number | null; durationMs: number | null; reason: string | null };
  truncated: boolean;
  bucketSeconds: number | null;
  rawSamples: number;
}

/** What a screen reader hears instead of the picture. */
export function summarize(data: RunTelemetryData): string {
  const peakCpu = Math.max(...data.samples.map(s => s.cpuPct));
  const peakRam = Math.max(...data.samples.map(s => s.ramMb));
  const startMs = Date.parse(data.run ?? data.samples[0]!.t);
  const lastMs = Date.parse(data.samples[data.samples.length - 1]!.t);
  const duration = data.end?.durationMs != null ? formatSpan(data.end.durationMs) : `${formatSpan(lastMs - startMs)} so far`;
  return `CPU and RAM of the run over ${duration}: peak CPU ${fmt(peakCpu)}%, peak RAM ${fmt(peakRam)} MB`
    + (data.kill ? ', the resource monitor killed the run' : '')
    + (data.end ? `, ${describeEndReason(data.end.reason, 'finished')}` : ', still running') + '.';
}

// Room for "hard 1234.5 MB" at 10px (about 5.6 units a character) after the plot.
const RIGHT = 84;
const PLOT_W = plotWidth(RIGHT);
const TICKS = [0, 0.25, 0.5, 0.75, 1];

interface PanelSpec {
  title: string;
  unit: string;
  pick: (s: { cpuPct: number; ramMb: number }) => number;
  /** Tailwind text colour; the line draws in currentColor, so the palette stays the theme's. */
  tone: string;
  soft: number | null;
  hard: number | null;
}

export function RunTelemetryChart({ data }: { data: RunTelemetryData }): React.ReactElement {
  const startMs = Date.parse(data.run ?? data.samples[0]!.t);
  const lastSampleMs = Date.parse(data.samples[data.samples.length - 1]!.t);
  const endMs = data.end ? Date.parse(data.end.t) : lastSampleMs;
  const spanMs = Math.max(endMs, lastSampleMs, startMs + 1000) - startMs;
  const x = (iso: string): number => PLOT_LEFT + (Math.min(Math.max(Date.parse(iso) - startMs, 0), spanMs) / spanMs) * PLOT_W;

  const panels: PanelSpec[] = [
    { title: 'CPU (%)', unit: '%', pick: s => s.cpuPct, tone: 'text-primary', soft: data.soft?.cpuPct ?? null, hard: data.hard?.cpuPct ?? null },
    { title: 'RAM (MB)', unit: ' MB', pick: s => s.ramMb, tone: 'text-content', soft: data.soft?.ramMb ?? null, hard: data.hard?.ramMb ?? null },
  ];

  return (
    <ChartSvg viewBox={`0 0 ${CHART_W} ${CHART_H}`} className="w-full h-auto text-muted" label={summarize(data)}>
      {panels.map((panel, index) => {
        const top = panelTop(index);
        const values = data.samples.map(panel.pick);
        const yMax = niceMax(Math.max(...values, panel.soft ?? 0, panel.hard ?? 0) * 1.05);
        const y = yScale(top, yMax);
        const path = data.samples.map((s, i) => `${i === 0 ? 'M' : 'L'}${x(s.t).toFixed(1)},${y(panel.pick(s)).toFixed(1)}`).join(' ');
        const killMoment = data.kill ? x(data.kill.t) : null;
        const limit = (kind: 'soft' | 'hard', value: number | null): React.ReactNode => value !== null && (
          <LimitLine
            kind={kind}
            testId={`${kind}-${index}`}
            d={flatPath(PLOT_LEFT, PLOT_LEFT + PLOT_W, y(value))}
            label={{ x: PLOT_LEFT + PLOT_W + 4, y: y(value) + 3, text: `${kind} ${fmt(value)}${panel.unit}` }}
          />
        );
        return (
          <g key={panel.title}>
            <PanelFrame index={index} title={panel.title} yMax={yMax} y={y} plotW={PLOT_W} />
            {TICKS.map(frac => (
              <line key={frac} x1={PLOT_LEFT + frac * PLOT_W} x2={PLOT_LEFT + frac * PLOT_W} y1={top} y2={top + PANEL_H} stroke="currentColor" strokeOpacity="0.1" />
            ))}
            {limit('soft', panel.soft)}
            {limit('hard', panel.hard)}
            <g className={panel.tone}>
              <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              {data.samples.length === 1 && <circle cx={x(data.samples[0]!.t)} cy={y(panel.pick(data.samples[0]!))} r="3" fill="currentColor" />}
            </g>
            {killMoment !== null && (
              <g className="text-danger">
                <line data-testid={`kill-${index}`} x1={killMoment} x2={killMoment} y1={top} y2={top + PANEL_H} stroke="currentColor" strokeWidth="2" />
                {index === 0 && <text x={killMoment} y={top - 8} fontSize="10" textAnchor="end" fill="currentColor">killed by the monitor</text>}
              </g>
            )}
          </g>
        );
      })}
      {data.end && (
        <g className={data.end.reason === 'resource-limit' || (data.end.exitCode != null && data.end.exitCode !== 0) ? 'text-danger' : 'text-content'}>
          <line data-testid="end-marker" x1={x(data.end.t)} x2={x(data.end.t)} y1={PLOT_TOP} y2={PLOTS_BOTTOM} stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 3" />
          <text x={Math.min(x(data.end.t), CHART_W - 4)} y={CHART_H - AXIS_H + 4 + 24} fontSize="10" textAnchor="end" fill="currentColor">
            {`end: ${describeEndReason(data.end.reason, 'finished')}${data.end.exitCode != null ? ` (exit ${data.end.exitCode})` : ''}`}
          </text>
        </g>
      )}
      <XAxisLabels
        plotW={PLOT_W}
        title="Elapsed time since the run started"
        labels={TICKS.map(frac => ({ x: PLOT_LEFT + frac * PLOT_W, text: formatSpan(frac * spanMs) }))}
      />
    </ChartSvg>
  );
}
