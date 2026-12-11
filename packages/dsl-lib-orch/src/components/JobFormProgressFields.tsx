import React from 'react';
import { Card, Collapsible, FieldSelect, FieldTextarea, VerticalStack } from '@wadeck-app/dsl-ui';
import { progressModeOf } from '../progress-modes.js';
import { PROGRESS_MODE_OPTIONS, type JobFormFieldsProps } from '../job-form-model.js';

export interface JobFormProgressFieldsProps extends JobFormFieldsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The "Progress" section: the strategy, and its options as JSON when it takes some. */
export function JobFormProgressFields({ values, change, errors, open, onOpenChange }: JobFormProgressFieldsProps): React.ReactElement {
  const selectedProgressMode = progressModeOf(values.progressMode);
  return (
    <Collapsible title="Progress" open={open} onOpenChange={onOpenChange}>
      <Card padding="sm" shadow={false}>
        <VerticalStack gap="gap-3">
          <FieldSelect
            label="Progress mode"
            value={values.progressMode}
            onChange={progressMode => change({ progressMode })}
            options={PROGRESS_MODE_OPTIONS}
            helpText={selectedProgressMode?.explanation}
          />
          {selectedProgressMode?.optionsExample !== undefined && (
            // The example goes in the description (visible while typing, unlike a placeholder).
            <FieldTextarea
              label={selectedProgressMode.optionsRequired === true ? 'Progress options (JSON, required)' : 'Progress options (JSON, optional)'}
              description={`Example: ${selectedProgressMode.optionsExample}`}
              value={values.progressOptions}
              onChange={progressOptions => change({ progressOptions })}
              rows={4}
              error={errors?.progressOptions}
            />
          )}
        </VerticalStack>
      </Card>
    </Collapsible>
  );
}
