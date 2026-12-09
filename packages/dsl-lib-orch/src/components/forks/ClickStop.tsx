import React from 'react';

/**
 * @fork
 * @upstream ClickStop
 * @lacks a wrapper that keeps a click on its controls from reaching a clickable row around them; DataTable runs the row click for a click on any cell content, and only Card skips nested controls
 * @considered Card, DataTable, TableRowActions, HorizontalStack
 */
export interface ClickStopProps {
  children: React.ReactNode;
}

/** Wraps controls (a link, a button) so that using one does not also run the click of the row they sit in. */
export function ClickStop({ children }: ClickStopProps): React.ReactElement {
  return <span onClick={e => e.stopPropagation()}>{children}</span>;
}
