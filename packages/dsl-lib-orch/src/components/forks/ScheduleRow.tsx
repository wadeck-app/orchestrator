import React from 'react';

/**
 * @fork
 * @upstream TimelineRow
 * @lacks a one-line row of narrow leading cell, flexible truncating middle cell and trailing cells that may hold buttons; ListRow is itself a button, HorizontalStack itemSizes fixed is 20rem wide
 * @considered HorizontalStack, DataTable, FigureRow, Text
 */
export interface ScheduleRowProps {
  /** Leading cell, narrow (a time). */
  lead: React.ReactNode;
  /** Middle cell: takes the room left and truncates instead of wrapping. */
  children: React.ReactNode;
  /** Trailing cells, kept at their own size (a relative time, an action). */
  trailing: React.ReactNode;
}

// @formatter:off
const ROW_CLS = 'flex items-center gap-3 px-2 py-1.5 rounded hover:bg-muted-bg text-sm';
// @formatter:on

export function ScheduleRow({ lead, children, trailing }: ScheduleRowProps): React.ReactElement {
  return (
    <div className={ROW_CLS}>
      <span className="shrink-0 w-12">{lead}</span>
      <span className="flex-1 min-w-0 truncate">{children}</span>
      <span className="shrink-0 flex items-center gap-3">{trailing}</span>
    </div>
  );
}
