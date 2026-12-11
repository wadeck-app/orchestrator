import React from 'react';
import { Card, Checkbox, Collapsible, FieldNumber, FieldSelect, FieldText, VerticalStack } from '@wadeck-app/dsl-ui';
import type { MissedFiring } from '../types.js';
import { MISSED_FIRING_OPTIONS, numericSetter, optionalNumericSetter, type JobFormFieldsProps } from '../job-form-model.js';
import { JobFormLivenessFields } from './JobFormLivenessFields.js';
import { KeyValueRowsField } from './KeyValueRowsField.js';

export interface JobFormAdvancedFieldsProps extends JobFormFieldsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The "Advanced options" section: limits on the run, liveness, exit code messages, environment, dependency, SLA, dry run. */
export function JobFormAdvancedFields({ values, change, errors, open, onOpenChange }: JobFormAdvancedFieldsProps): React.ReactElement {
  return (
    <Collapsible title="Advanced options" open={open} onOpenChange={onOpenChange}>
      <Card padding="sm" shadow={false}>
        <VerticalStack gap="gap-4">
          <FieldNumber
            label="Timeout (seconds)"
            description="Kill the run after this long. 0 means no timeout, for a process that must stay up."
            value={values.timeoutSeconds}
            onChange={optionalNumericSetter(timeoutSeconds => change({ timeoutSeconds }))}
            min={0}
          />
          <FieldNumber
            label="Max concurrent runs"
            description="Empty means no limit. At the limit, a new start is skipped and recorded as already running; Run now can force one."
            value={values.maxConcurrency}
            onChange={optionalNumericSetter(maxConcurrency => change({ maxConcurrency }))}
            min={1}
          />
          {values.type !== 'manual' && (
            <FieldSelect
              label="Missed firing"
              value={values.missedFiring}
              onChange={v => change({ missedFiring: v as MissedFiring })}
              options={MISSED_FIRING_OPTIONS}
            />
          )}

          <JobFormLivenessFields values={values} change={change} errors={errors} />

          <KeyValueRowsField
            label="Exit code messages"
            description="Show a custom message in the tray when the job exits with a specific code."
            rows={values.exitCodePairs}
            onChange={exitCodePairs => change({ exitCodePairs })}
            keyLabel="Exit code"
            valueLabel="Exit code message"
            keyPlaceholder="exit code"
            valuePlaceholder="message"
            keyType="number"
            removeLabel={n => `Remove exit code ${n}`}
            addLabel="Add exit code"
          />

          <KeyValueRowsField
            label="Environment variables"
            description="Extra env vars injected into the job process."
            rows={values.envPairs}
            onChange={envPairs => change({ envPairs })}
            keyLabel="Environment variable key"
            valueLabel="Environment variable value"
            keyPlaceholder="KEY"
            valuePlaceholder="value"
            removeLabel={n => `Remove environment variable ${n}`}
            addLabel="Add variable"
          />

          <FieldText label="Run after job (ID)" value={values.dependsOn} onChange={dependsOn => change({ dependsOn })} placeholder="Leave empty for no dependency" />

          <FieldNumber label="SLA window (minutes, 0 = disabled)" value={values.slaWindowMinutes} onChange={numericSetter(slaWindowMinutes => change({ slaWindowMinutes }))} min={0} />

          <Checkbox
            label="Supports dry run (appends --dry-run to command)"
            checked={values.dryRunSupported}
            onChange={e => change({ dryRunSupported: e.target.checked })}
          />
        </VerticalStack>
      </Card>
    </Collapsible>
  );
}
