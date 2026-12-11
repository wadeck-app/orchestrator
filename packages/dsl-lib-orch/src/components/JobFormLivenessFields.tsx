import React from 'react';
import { FieldSelect, FieldText, VerticalStack } from '@wadeck-app/dsl-ui';
import type { LivenessStrategy } from '../types.js';
import { LIVENESS_TIMEOUT_DEFAULT_SECONDS } from '../liveness-timeout.js';
import { LIVENESS_OPTIONS, type JobFormFieldsProps } from '../job-form-model.js';

/** The liveness check: the strategy, then the box each strategy needs. */
export function JobFormLivenessFields({ values, change, errors }: JobFormFieldsProps): React.ReactElement {
  return (
    <VerticalStack gap="gap-4">
      <FieldSelect
        label="Liveness check"
        value={values.livenessStrategy}
        onChange={v => change({ livenessStrategy: v as LivenessStrategy })}
        options={LIVENESS_OPTIONS}
      />
      {values.livenessStrategy === 'portFile' && (
        <FieldText label="Port file path" value={values.livenessPort} onChange={livenessPort => change({ livenessPort })} placeholder="/tmp/app.port" />
      )}
      {values.livenessStrategy === 'command' && (
        <FieldText label="Liveness command" value={values.livenessCommand} onChange={livenessCommand => change({ livenessCommand })} placeholder="curl -sf http://localhost:3000/health" />
      )}
      {values.livenessStrategy === 'command' && (
        // FieldText with type="number", step="any" and a placeholder (same reason as ResourceLimitsFields):
        // FieldNumber has neither, and the default belongs in the empty box.
        <FieldText
          id="liveness-timeout"
          type="number"
          step="any"
          label="Liveness timeout (seconds)"
          value={values.livenessTimeout}
          placeholder={String(LIVENESS_TIMEOUT_DEFAULT_SECONDS)}
          helpText={`The liveness command is killed after this long and the target counts as not alive, so the job starts. Whole seconds, 1 to 3600. Empty means ${LIVENESS_TIMEOUT_DEFAULT_SECONDS} s.`}
          error={errors?.livenessTimeout}
          onChange={livenessTimeout => change({ livenessTimeout })}
        />
      )}
    </VerticalStack>
  );
}
