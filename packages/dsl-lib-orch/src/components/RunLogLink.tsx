import React from 'react';
import { ButtonLink } from '@wadeck-app/dsl-ui';
import { appPath } from '../runtime-config.js';

/**
 * The run's log file stamp, as RunLogger names it: colons to dashes, milliseconds dropped.
 *
 * Duplicating the rule is what makes the link land on the right run; deriving it from the displayed
 * locale string would produce a name no file has, and the pane would quietly fall back to the live
 * tail rather than say the run was not found.
 */
export function runName(startedAt: string): string {
  return startedAt.replace(/:/g, '-').slice(0, 19);
}

/** The logs page opened on one run, with the host's route prefix (`/modules/<id>` inside app-core, none in orch-app). */
export function runLogPath(jobId: string, startedAt: string): string {
  return appPath(`/jobs/${jobId}/logs?run=${encodeURIComponent(runName(startedAt))}`);
}

export interface RunLogLinkProps {
  jobId: string;
  startedAt: string;
  /** A name of the shared dsl-ui icon list, drawn before the text (`file-text`). */
  icon?: string;
  /** The link text. */
  children: string;
}

/**
 * A link to one run's log. The router-or-plain-anchor choice (the failure overlay is mounted by hosts that may not wrap it
 * in a router) is dsl-ui's: ButtonLink, `link` variant, underlined only on hover (a column of "Logs" links is not running text).
 *
 * Deliberately unannotated for the component registry: an internal building block, not a DSL node type.
 */
export function RunLogLink({ jobId, startedAt, icon, children }: RunLogLinkProps): React.ReactElement {
  return <ButtonLink variant="link" underline="hover" to={runLogPath(jobId, startedAt)} label={children} icon={icon} />;
}
