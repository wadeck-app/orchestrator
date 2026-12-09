import React from 'react';
import { Play } from 'lucide-react';
import { Tooltip } from '@wadeck-app/dsl-ui';

/**
 * @fork
 * @upstream StatusDotRow
 * @lacks a compact row of small coloured state dots (the last N runs, newest first) with one tooltip for the row and a play mark for the entry in progress; Progress, Badge and the chart components draw one value, not a strip of states
 * @considered Badge, Progress, Icon, Chart, Tooltip
 */
export interface StatusDotRowProps {
  dots: StatusDot[];
  /** The tooltip of the whole row (the dsl-ui one). Without it the row has none. */
  tooltip?: string;
}

export type StatusDotKind = 'success' | 'danger' | 'warning' | 'muted' | 'empty' | 'active';

export interface StatusDot {
  /** Written as `data-run-state` on the dot, for a test or a host that finds it again. */
  state: string;
  kind: StatusDotKind;
  /** The accessible name of an `active` entry (a play mark carries one; a dot is described by the row's tooltip). */
  label?: string;
}

// @formatter:off
// violations-suppress-start: tailwind/no-raw-color-class pass/fail dot colors have no semantic-token equivalents in design system
const DOT_CLASS: Record<Exclude<StatusDotKind, 'active'>, string> = {
  success: 'bg-green-500',
  danger:  'bg-red-500',
  warning: 'bg-orange-400',
  // Muted on purpose: a skipped run reports nothing, so it must not read as an outcome. Darker than the empty slot so it is still visibly a recorded run.
  muted:   'bg-muted',
  empty:   'bg-border',
};
// violations-suppress-end: tailwind/no-raw-color-class
// @formatter:on

/**
 * The dots, in order. An `active` entry is a play triangle, not a dot: a grey circle among coloured ones says "no result" far more
 * than "going". Blue (the primary token) rather than amber - it is activity, not a warning.
 */
export function StatusDotRow({ dots, tooltip }: StatusDotRowProps): React.ReactElement {
  const row = (
    <div className="flex items-center gap-0.5">
      {dots.map((dot, i) => dot.kind === 'active'
        ? <Play key={i} size={8} data-run-state={dot.state} data-run-dot="" aria-label={dot.label ?? dot.state} className="text-primary fill-current shrink-0" />
        : <span key={i} data-run-state={dot.state} data-run-dot="" className={`w-1.5 h-1.5 rounded-full ${DOT_CLASS[dot.kind]}`} />)}
    </div>
  );
  return tooltip === undefined ? row : <Tooltip content={tooltip}>{row}</Tooltip>;
}
