import React from 'react';
import { ButtonLink } from '@wadeck-app/dsl-ui';
import { appPath } from '../runtime-config.js';

export interface PageLinkProps {
  /** Path inside the module, e.g. "/" for the Jobs page; the host's route prefix is added. */
  path: string;
  /** The link text. */
  children: string;
}

/**
 * A link to one of the module's pages, with the host's route prefix. Same rule as JobLink: ButtonLink, `link` variant.
 *
 * Deliberately unannotated for the component registry: an internal building block, not a DSL node type.
 */
export function PageLink({ path, children }: PageLinkProps): React.ReactElement {
  return <ButtonLink variant="link" to={appPath(path)} label={children} />;
}
