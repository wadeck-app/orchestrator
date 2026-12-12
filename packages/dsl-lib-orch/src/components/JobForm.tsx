import React, { useId } from 'react';
import type { Job, JobFormPayload } from '../types.js';
import { retryConflictMessage } from '../restart-policy.js';
import { useJobForm } from '../hooks/useJobForm.js';
import { ButtonAction, ButtonCancel, Collapsible, FormScope, HorizontalStack, Notice, VerticalStack } from '@wadeck-app/dsl-ui';
import { ResourceLimitsFields } from './ResourceLimitsFields.js';
import { RestartFields } from './RestartFields.js';
import { JobFormIdentityFields } from './JobFormIdentityFields.js';
import { JobFormScheduleFields } from './JobFormScheduleFields.js';
import { JobFormAdvancedFields } from './JobFormAdvancedFields.js';
import { JobFormProgressFields } from './JobFormProgressFields.js';

export interface JobFormProps {
  initial?: Partial<Job>;
  onSubmit: (data: JobFormPayload) => Promise<void>;
  onCancel: () => void;
  /**
   * A save the form cannot see, still in flight.
   *
   * Under the DSL the brain owns the HTTP call, so the `onSubmit` this form awaits resolves as soon
   * as the event is published - long before the request finishes. The internal `loading` therefore
   * flashes off immediately and the Save button goes back to looking idle mid-save, which is half
   * of why saving appeared to do nothing. This carries the brain's own `$pending`.
   */
  busy?: boolean;
}

/**
 * @registryCategory composite
 * @registryTags form job edit create
 */
export function JobForm({ initial, onSubmit, onCancel, busy }: JobFormProps): React.ReactElement {
  const formId = useId();
  const { isCreating, values, change, sections, setSection, errors, submitError, loading, handleSubmit } = useJobForm({ initial, onSubmit });
  return (
    <FormScope id={formId} onSubmit={() => { void handleSubmit(); }}>
      <VerticalStack gap="gap-4">
        <JobFormIdentityFields isCreating={isCreating} values={values} change={change} errors={errors} />

        <JobFormScheduleFields values={values} change={change} errors={errors} />

        <RestartFields
          enabled={values.restart.enabled}
          onToggle={enabled => change(prev => ({ restart: { ...prev.restart, enabled } }))}
          inputs={values.restart.inputs}
          onChange={inputs => change(prev => ({ restart: { ...prev.restart, inputs } }))}
          errors={errors?.restart ?? {}}
          timeoutSeconds={values.timeoutSeconds}
          lockedReason={retryConflictMessage(initial ?? {}) ?? undefined}
          conflictError={errors?.restartConflict}
        />

        <JobFormAdvancedFields
          values={values}
          change={change}
          errors={errors}
          open={sections.advanced}
          onOpenChange={open => setSection('advanced', open)}
        />

        <Collapsible title="Resource limits" open={sections.limits} onOpenChange={open => setSection('limits', open)}>
          <ResourceLimitsFields inputs={values.limitInputs} onChange={limitInputs => change({ limitInputs })} errors={errors?.resourceLimits ?? {}} />
        </Collapsible>

        <JobFormProgressFields
          values={values}
          change={change}
          errors={errors}
          open={sections.progress}
          onOpenChange={open => setSection('progress', open)}
        />

        {/* Directly above the button that failed, so the cause is where the eye already is. */}
        {submitError !== null && <Notice variant="danger" maxLines={6} label={`Could not save: ${submitError}`} />}

        <HorizontalStack gap="gap-2" justify="justify-end">
          {/* dsl-ui buttons are type="button" unless they say otherwise, so Cancel does not submit the form it sits in. */}
          <ButtonCancel onCancel={onCancel} />
          {/* `loading || busy`: under the DSL the brain owns the request, so `onSubmit` resolves
              immediately and the internal `loading` flickers off while the save is still in flight.
              `busy` carries the brain's own $pending, which is the only thing that knows. */}
          <ButtonAction label="Save" variant="primary" type="submit" loading={loading || busy === true} />
        </HorizontalStack>
      </VerticalStack>
    </FormScope>
  );
}
