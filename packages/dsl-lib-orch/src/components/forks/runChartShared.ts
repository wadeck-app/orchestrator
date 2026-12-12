/*
 * What ResourceHistoryChart and RunTelemetryChart share and dsl-ui does not offer: the geometry of two stacked panels
 * (CPU over RAM), the scales, and the words. Pure: no React here, the drawing parts are in RunChartParts.tsx.
 */

export const CHART_W = 640;
export const PLOT_LEFT = 52;
export const PANEL_H = 84;
export const PANEL_GAP = 34;
export const PLOT_TOP = 22;
export const AXIS_H = 44;
/** Bottom of the second panel: where the x axis labels start. */
export const PLOTS_BOTTOM = PLOT_TOP + PANEL_H * 2 + PANEL_GAP;
export const CHART_H = PLOTS_BOTTOM + AXIS_H;

/** Width of the plot for a chart that keeps `right` units free on its right edge. */
export const plotWidth = (right: number): number => CHART_W - PLOT_LEFT - right;

/** Top edge of panel `index` (0 is CPU, 1 is RAM). */
export const panelTop = (index: number): number => PLOT_TOP + index * (PANEL_H + PANEL_GAP);

/** Maps a value to its height in the panel whose top edge is `top`, for an axis that runs from 0 to `yMax`. */
export const yScale = (top: number, yMax: number) => (value: number): number => top + PANEL_H - (value / yMax) * PANEL_H;

export const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** "45s", "12m 30s", "1h 05m": a duration read off an axis or a sentence. */
export function formatSpan(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) {
    return `${s}s`;
  }
  const m = Math.floor(s / 60);
  if (m < 60) {
    const rem = s % 60;
    return rem === 0 ? `${m}m` : `${m}m ${String(rem).padStart(2, '0')}s`;
  }
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

/** A round top for an axis, so the ticks read as 0 / 50 / 100 and not 0 / 47.3 / 94.6. */
export function niceMax(value: number): number {
  if (!(value > 0)) {
    return 1;
  }
  const magnitude = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (value <= step * magnitude) {
      return step * magnitude;
    }
  }
  return 10 * magnitude;
}

/** The end reasons the daemon records, in words. An unknown one is shown as it is rather than hidden. `none` words a run that ended on its own. */
export function describeEndReason(reason: string | null | undefined, none: string): string {
  switch (reason) {
    case null:
    case undefined: return none;
    case 'timeout': return 'stopped: timeout';
    case 'manual-kill': return 'stopped by the user';
    case 'resource-limit': return 'stopped: over its resource budget';
    default: return `ended: ${reason}`;
  }
}

/** A flat segment from `x1` to `x2` at height `y`, as a path. */
export const flatPath = (x1: number, x2: number, y: number): string => `M${x1.toFixed(1)},${y.toFixed(1)} L${x2.toFixed(1)},${y.toFixed(1)}`;

export type LimitKind = 'soft' | 'hard';

/** Tailwind text colour (the line draws in currentColor, so the palette stays the theme's) and dash of each limit line. */
export const LIMIT_STYLE: Record<LimitKind, { tone: string; dash: string }> = {
  soft: { tone: 'text-warning', dash: '4 3' },
  hard: { tone: 'text-danger', dash: '9 4' },
};
