import React from 'react';
import { BackLink, Text } from '@wadeck-app/dsl-ui';
import { useWidePane } from './log-pane-width.js';
import { appPath } from '../runtime-config.js';

// One row: back link, job name, page kind. Replaces a stacked back link, a text-2xl page title and a "Logs"
// subtitle, which together pushed the first log line to y=243 on a 900px viewport - 27% of the screen before
// any content.
//
// No separator glyph between the crumbs. A middle dot was tried and rejected: colour and spacing already
// separate them, and punctuation dropped between words to imply structure is decoration.

export interface LogPageBreadcrumbProps {
  jobId: string;
  /** Human-readable job name; falls back to the id when the job has no label. */
  jobLabel?: string;
}

/**
 * @registryCategory composite
 * @registryTags header navigation log
 */
export function LogPageBreadcrumb({ jobId, jobLabel }: LogPageBreadcrumbProps): React.ReactElement {
  // Follows the pane's width so the two stay aligned. The page asks PageContent for `full`, so without this
  // the arrow would sit at the viewport edge while the pane below it was centred. The narrow column is PageContent's own
  // default (`xl`), which is what the pane (LogShell) uses when the preference is off.
  const [widePane] = useWidePane();
  return (
    <BackLink to={appPath(`/jobs/${jobId}`)} maxWidth={widePane ? 'full' : 'xl'}>
      <Text size="sm" weight="medium" truncate text={jobLabel ?? jobId} />
      <Text size="sm" tone="muted" text="Logs" />
    </BackLink>
  );
}
