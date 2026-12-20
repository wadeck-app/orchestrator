import React from 'react';
import { Notice, PageHeader, VerticalStack } from '@wadeck-app/dsl-ui';
import type { Job, JobFormPayload } from '../types.js';
import { getErrorMessage } from '../types.js';
import { JobForm } from './JobForm.js';

export interface JobFormSectionProps {
  jobId?: string;
  initial?: { job: Job };
  /**
   * DSL $outputs callbacks -- injected via registry-overrides. Takes the payload, not Partial<Job>:
   * the whole object becomes the PUT body, and `unset` is what carries the fields the user emptied.
   */
  onSubmit?: (data: JobFormPayload) => void | Promise<void>;
  onCancel?: () => void;
  /**
   * Bound to `$brains.<id>.$pending` in the YAML page.
   *
   * The brain owns the request, so this component cannot tell when the save finishes - awaiting
   * `onSubmit` returns as soon as the event is published. Without this the Save button looked idle
   * for the whole duration of the save.
   */
  saving?: boolean;
}

/**
 * @registryCategory composite
 * @registryTags job form create edit
 */
export function JobFormSection({ jobId, initial, onSubmit: onSubmitProp, onCancel, saving }: JobFormSectionProps): React.ReactElement {
  const isEdit = Boolean(jobId);
  const [error, setError] = React.useState<string | null>(null);

  const handleSubmit = async (data: JobFormPayload) => {
    if (!onSubmitProp) {
      setError('[JobFormSection] onSubmit is not wired -- wire it to an $actions entry in the YAML page (onSubmit: $name)');
      console.error('[JobFormSection] onSubmit prop is required -- wire it to an $actions entry in the YAML page');
      return;
    }
    setError(null);
    try {
      await onSubmitProp(data);
    } catch (e) {
      setError(getErrorMessage(e));
    }
  };

  return (
    <VerticalStack gap="gap-4">
      <PageHeader title={isEdit ? 'Edit job' : 'Add job'} />
      {error && <Notice label={error} variant="danger" maxLines={6} />}
      <JobForm
        key={initial?.job?.id ?? 'new'}
        initial={initial?.job}
        onSubmit={handleSubmit}
        onCancel={onCancel ?? (() => window.history.back())}
        busy={saving}
      />
    </VerticalStack>
  );
}
