import React from 'react';
import { Divider, HorizontalStack, Spinner, Text, VerticalStack } from '@wadeck-app/dsl-ui';
import { AuditEntryRow, type AuditEntry } from './AuditEntryRow.js';
import { CannotBeRead } from '../cannot-be-read.js';
import type { SourceFailure } from '../source-failure.js';

export interface AuditListProps {
  entries?: AuditEntry[];
  /** Set by the page from `$ctx.$sourceErrors.<source>` when the entries failed to load: said instead of a spinner that never ends. */
  loadError?: SourceFailure;
}

/**
 * @registryCategory composite
 * @registryTags audit list entries icons
 */
export function AuditList({ entries, loadError }: AuditListProps): React.ReactElement {
  if (!entries && loadError !== undefined) {
    return <CannotBeRead failure={loadError} />;
  }
  // dsl-ui's Spinner rather than a hand-rolled div: the raw one had no role and no accessible name,
  // so a screen reader was told nothing at all while the page was loading.
  if (!entries) {
    return (
      <HorizontalStack justify="justify-center">
        <Spinner size="lg" />
      </HorizontalStack>
    );
  }
  if (entries.length === 0) {
    return (
      <HorizontalStack justify="justify-center">
        <Text text="No audit entries." tone="muted" />
      </HorizontalStack>
    );
  }
  // Rows are separated by a Divider, with the gap of the stack on both sides of it: the same rhythm as the
  // old divide-y list, whose rows carried their own vertical padding.
  return (
    <VerticalStack gap="gap-2">
      {entries.map((entry, i) => (
        <React.Fragment key={i}>
          {i > 0 && <Divider />}
          <AuditEntryRow entry={entry} />
        </React.Fragment>
      ))}
    </VerticalStack>
  );
}
