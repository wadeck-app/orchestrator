import React from 'react';
import { ButtonLink } from '@wadeck-app/dsl-ui';
import { appPath } from '../runtime-config.js';

export interface JobLinkProps {
  jobId: string;
}

/**
 * A link to a job's page, with the host's route prefix. The router-or-plain-anchor choice (widgets are mounted by
 * hosts that may not wrap them in a router) is dsl-ui's: ButtonLink, `link` variant.
 *
 * Deliberately unannotated for the component registry: an internal building block, not a DSL node type.
 */
export function JobLink({ jobId }: JobLinkProps): React.ReactElement {
  return <ButtonLink variant="link" to={appPath(`/jobs/${encodeURIComponent(jobId)}`)} label={jobId} />;
}
