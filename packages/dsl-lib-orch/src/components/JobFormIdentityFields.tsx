import React from 'react';
import { FieldText, FieldTextarea, Text, VerticalStack } from '@wadeck-app/dsl-ui';
import { DESCRIPTION_MAX_LENGTH } from '../types.js';
import type { JobFormFieldsProps } from '../job-form-model.js';
import { TagsField } from './TagsField.js';

export interface JobFormIdentityFieldsProps extends JobFormFieldsProps {
  isCreating: boolean;
}

/** The fields that name the job: id (create only), label, description, tags. */
export function JobFormIdentityFields({ isCreating, values, change, errors }: JobFormIdentityFieldsProps): React.ReactElement {
  const descriptionLength = values.description.trim().length;
  return (
    <VerticalStack gap="gap-4">
      {/* Create only. It is the registry key, the URL segment and what `orch trigger <id>` takes,
          so it is the one field the daemon cannot invent. */}
      {isCreating && (
        <FieldText
          label="Id"
          value={values.jobId}
          onChange={jobId => change({ jobId })}
          placeholder="my-job"
          error={errors?.id}
          required
        />
      )}

      <FieldText label="Label" value={values.label} onChange={label => change({ label })} placeholder="My job" error={errors?.label} required />

      {/* Documentation for humans, so it sits next to the name and not among the advanced options.
          The counter is outside the field because FieldTextarea has no slot for one; it turns to the
          danger tone past the limit, and the refusal itself is announced as an alert on submit. */}
      <VerticalStack gap="gap-1">
        <FieldTextarea
          label="Description"
          description="Shown on the job card and the job page. Plain text, up to 2000 characters."
          value={values.description}
          onChange={description => change({ description })}
          rows={3}
          error={errors?.description}
        />
        <Text tone={descriptionLength > DESCRIPTION_MAX_LENGTH ? 'danger' : 'muted'} size="xs" text={`${descriptionLength} / ${DESCRIPTION_MAX_LENGTH}`} />
      </VerticalStack>

      <TagsField value={values.tagInput} onChange={tagInput => change({ tagInput })} />
    </VerticalStack>
  );
}
