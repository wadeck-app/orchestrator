import React from 'react';
import { Text } from '@wadeck-app/dsl-ui';
import { cannotBeReadMessage, type SourceFailure } from './source-failure.js';

/**
 * The text a list shows in place of its "no data" text when its source failed. Plain muted text, not an alert:
 * the page already announces the failure once (a second alert says the same thing twice to a screen reader).
 */
export function CannotBeRead({ failure }: { failure: SourceFailure }): React.ReactElement {
  return <Text text={cannotBeReadMessage(failure)} tone="muted" size="sm" />;
}
