import React from 'react';
import { Tooltip } from '@wadeck-app/dsl-ui';

/**
 * @fork
 * @upstream DimmableRow
 * @lacks a row that a full-width Tooltip describes: HorizontalStack (`as: span`, `dimmed`) and Tooltip `fill` exist since 561, but Tooltip links its card with `aria-describedby` on its single child and HorizontalStack does not write that attribute, so the row would have no accessible description (checked: tooltipOf(row) is null)
 * @considered HorizontalStack, Tooltip, Text, Progress
 */
export interface DimmableRowProps {
  /** Fades the whole row (a figure the daemon is not sure about). Written as `data-dimmed="true"` for a test or a host. */
  dimmed?: boolean;
  /** Takes the whole width of the parent and lets its last child shrink (a row of its own); otherwise the row is as wide as its content. */
  fill?: boolean;
  /** The tooltip of the whole row (the dsl-ui one). Without it the row has none. */
  tooltip?: string;
  /** Data attributes of the row (`data-progress-state`...). */
  [dataAttribute: `data-${string}`]: string | undefined;
  children: React.ReactNode;
}

/** A row of atoms, centred, 8px apart. */
export function DimmableRow({ dimmed = false, fill = false, tooltip, children, ...data }: DimmableRowProps): React.ReactElement {
  const row = (
    <span
      {...data}
      data-dimmed={dimmed ? 'true' : undefined}
      data-fill={fill ? 'true' : undefined}
      className={`${fill ? 'flex w-full min-w-0' : 'inline-flex'} items-center gap-2 ${dimmed ? 'opacity-60' : ''}`}
    >
      {children}
    </span>
  );
  // The Tooltip's own wrapper is inline-flex: it takes the width and may shrink only when told to.
  return tooltip === undefined
    ? row
    : <Tooltip content={tooltip} className={fill ? 'w-full min-w-0' : undefined}>{row}</Tooltip>;
}
