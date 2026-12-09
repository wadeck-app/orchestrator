import React, { useRef } from 'react';
import { Progress, Text, formatDurationText, formatRemainingText, useTickingClock } from '@wadeck-app/dsl-ui';
import type { ProgressEstimate } from '../types.js';
import { DimmableRow } from './forks/DimmableRow.js';

export interface JobProgressProps {
  /** The `progress` of GET /api/jobs/{id}. Nothing is rendered for null/absent: the job has no open run, or the first poll has not answered yet. */
  progress?: ProgressEstimate | null;
  /** "Now" in epoch millis. Defaults to this machine's clock moved onto the daemon's; the tests pass a fixed value. */
  nowMs?: number;
  /**
   * Take the whole width of the parent: the bar and the percentage keep their size, the end text takes what is left and is
   * cut with an ellipsis (its full text is the title) only if it cannot fit. For a row of its own, such as the job card's.
   */
  fill?: boolean;
}

/**
 * Obsolete for a dsl-ui Progress since 2026.12.9-488, which outlines its unfilled track with the 3:1 token itself: nothing of this
 * file uses it any more. Kept only for the bars JobCard still wraps in it (its uptime bar), until JobCard is migrated; then this
 * export, the `--color-progress-track` token of src/styles/orchestrator.css and tailwind.config.ts, and test/progress-track.test.ts go.
 */
export const PROGRESS_TRACK_CLS = '[&_[role=progressbar]]:bg-progress-track';

const TWO_DIGITS = (n: number): string => String(n).padStart(2, '0');

/**
 * "in <1 min", "in 6 min", "in 2 h 05 min" up to six hours; then whole hours ("in 14 h", rounded up like the minutes) and, from a day,
 * days and hours ("in 1 d 2 h"). Once the end time has passed, how long ago: "due now" within the first minute, then "+3 min over",
 * "+1 h 05 min over" (the next poll replaces the estimate with the daemon's own reading).
 *
 * The wording is dsl-ui's (`formatRemainingText`) except the first minute past the end, which dsl-ui spells "now"
 * at exactly zero and "+38 s over" after: here it stays "due now", the text the cards have always shown.
 */
export function formatRemaining(ms: number): string {
  if (ms <= 0 && -ms < 60_000) {
    return 'due now';
  }
  return formatRemainingText(ms);
}

/**
 * What a run that is past its usual duration says: how long past, counted on from the poll, then the usual duration. Led by the
 * overrun because a card truncates the daemon's reason to one line and the strategy's name came first. Null when the daemon sent
 * no overrun (an older daemon, another strategy): the reason is then the text.
 */
function overdueText(progress: ProgressEstimate, now: number): string | null {
  const overrun = progress.detail?.overrunMs;
  const target = progress.detail?.targetMs;
  if (typeof overrun !== 'number' || typeof target !== 'number') {
    return null;
  }
  const sincePoll = Math.max(0, now - Date.parse(progress.serverNow));
  const total = overrun + (Number.isNaN(sincePoll) ? 0 : sincePoll);
  const span = total < 60_000 ? `${Math.floor(total / 1000)} s` : `${Math.floor(total / 60_000)} min`;
  return `+${span} over (usual up to ${formatDurationText(target)})`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const startOfDay = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/**
 * Local end time: "HH:MM" today, "tomorrow HH:MM", the weekday ("Thu 03:10") up to six days ahead, "MM-DD HH:MM" beyond
 * (and for an end before today).
 */
export function formatEndTime(etaAt: string, nowMs: number): string {
  const eta = new Date(etaAt);
  const hhmm = `${TWO_DIGITS(eta.getHours())}:${TWO_DIGITS(eta.getMinutes())}`;
  // Rounded: a day is 23 or 25 hours across a clock change.
  const days = Math.round((startOfDay(eta) - startOfDay(new Date(nowMs))) / 86_400_000);
  if (days === 0) {
    return hhmm;
  }
  if (days === 1) {
    return `tomorrow ${hhmm}`;
  }
  if (days >= 2 && days <= 6) {
    return `${WEEKDAYS[eta.getDay()]!} ${hhmm}`;
  }
  return `${TWO_DIGITS(eta.getMonth() + 1)}-${TWO_DIGITS(eta.getDate())} ${hhmm}`;
}

/** Same cap as the daemon's: a run that is still open never reads 100 %. */
const CAP = 0.99;

/**
 * "Now" for an estimate, in epoch millis, on the daemon's clock, and a re-render every second while the estimate has an end
 * time to count down to. The offset between the two clocks is fixed when an estimate first arrives (a new `serverNow`).
 * `nowMs` replaces the clock (and the tick) for the tests.
 *
 * Shared by JobProgress and the cells of the list view, so a card and a table row never disagree on the countdown.
 */
export function useProgressNow(progress: ProgressEstimate | null | undefined, nowMs?: number): number {
  const skew = useRef<{ serverNow: string; ms: number } | null>(null);

  if (progress != null && (skew.current === null || skew.current.serverNow !== progress.serverNow)) {
    skew.current = { serverNow: progress.serverNow, ms: Date.parse(progress.serverNow) - Date.now() };
  }
  // An end time to count down to, or an overrun to count on: both change every second. `nowMs` replaces the clock and the tick.
  return useTickingClock({
    active: progress != null && (progress.etaAt !== null || typeof progress.detail?.overrunMs === 'number'),
    offsetMs: skew.current === null || Number.isNaN(skew.current.ms) ? 0 : skew.current.ms,
    nowMs,
  });
}

/** What to write when there is no percentage: the daemon's one-sentence `detail.summary` if it sent one, else the reason. */
export function noEstimateText(progress: ProgressEstimate): string {
  const summary = progress.detail?.summary;
  return typeof summary === 'string' && summary !== '' ? summary : progress.reason;
}

/** What an estimate says at a given "now":the shared reading behind the card's row and the list view's two cells. */
export interface ProgressView {
  /** `none`: no percentage (the reason says why). `overdue`: a percentage but no end time. */
  state: 'none' | 'estimate' | 'overdue';
  /** Percentage to draw, 0-99; only meaningful unless `state` is `none`. */
  pct: number;
  /** "ends ~14:32 (in 6 min)" for an estimate, the reason otherwise. */
  detail: string;
  low: boolean;
  /** Strategy-qualified reason, for a tooltip. */
  tooltip: string;
}

/**
 * Between two polls the percentage is moved toward the cap along the line to the end time, so a 30 s poll does not make the
 * bar look frozen. The estimate itself is only ever replaced by the next poll.
 */
export function viewProgress(progress: ProgressEstimate, now: number): ProgressView {
  const tooltip = `${progress.reason}${progress.strategyId ? ` [strategy: ${progress.strategyId}]` : ''}`;
  const low = progress.confidence === 'low';
  if (progress.progress === null) {
    return { state: 'none', pct: 0, detail: noEstimateText(progress), low, tooltip };
  }
  if (progress.etaAt === null) {
    return { state: 'overdue', pct: Math.round(progress.progress * 100), detail: overdueText(progress, now) ?? progress.reason, low, tooltip };
  }
  const serverNow = Date.parse(progress.serverNow);
  const eta = Date.parse(progress.etaAt);
  const span = eta - serverNow;
  const frac = span > 0 ? Math.min(1, Math.max(0, (now - serverNow) / span)) : 1;
  const shown = Math.min(CAP, progress.progress + (CAP - progress.progress) * frac);
  return {
    state: 'estimate',
    pct: Math.round(shown * 100),
    detail: `ends ~${formatEndTime(progress.etaAt, now)} (${formatRemaining(eta - now)})`,
    low,
    tooltip,
  };
}

/** The tooltip of a row that cannot show the low confidence in its text. */
function fullTooltip(tooltip: string, low: boolean): string {
  return low ? `${tooltip} - low confidence` : tooltip;
}

/**
 * Progress bar and end time of a running job, from the daemon's estimate (history of the job's past runs).
 *
 * Between two polls the percentage is moved toward the cap along the line to the end time, and the remaining time
 * counts down against the daemon's clock, so a 30 s poll does not make the bar look frozen. The estimate itself is
 * only ever replaced by the next poll.
 *
 * @registryCategory composite
 * @registryTags job progress eta running
 */
export function JobProgress({ progress, nowMs, fill = false }: JobProgressProps): React.ReactElement | null {
  const now = useProgressNow(progress, nowMs);

  if (progress == null) {
    return null;
  }

  const { state, pct, detail, low, tooltip } = viewProgress(progress, now);

  if (state === 'none') {
    // The reason can be several sentences (one per strategy): the daemon's short summary when it has one, one truncated
    // line in every layout, the whole reason in the tooltip.
    return (
      <DimmableRow data-progress-state="none" fill={fill} tooltip={progress.reason}>
        <Text text={noEstimateText(progress)} tone="muted" size="xs" truncate maxWidth={fill ? undefined : 'xl'} />
      </DimmableRow>
    );
  }

  const fullDetail = `${detail}${low ? ' - low confidence' : ''}`;

  return (
    <DimmableRow
      data-progress-state={state}
      data-confidence={progress.confidence}
      dimmed={low}
      fill={fill}
      // On a card the row is one truncated line: the tooltip carries the low confidence the visible text leaves out.
      tooltip={fill ? fullTooltip(tooltip, low) : tooltip}
    >
      <Progress value={pct} layout="inline" size="sm" showValue valueLabel={`${pct}%`} />
      {/* On a card the row is one truncated line: the faded bar, the ~ and the tooltip already say 'low confidence'. */}
      <Text text={fill ? detail : fullDetail} tone="muted" size="xs" truncate={fill} data={{ 'progress-detail': true }} />
    </DimmableRow>
  );
}

