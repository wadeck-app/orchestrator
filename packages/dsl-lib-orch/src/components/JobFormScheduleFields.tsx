import React from 'react';
import { FieldDateTime, FieldNumber, FieldSelect, FieldText, VerticalStack } from '@wadeck-app/dsl-ui';
import { describeCron } from '../cron-describe.js';
import { MANUAL_TYPE_HINT, numericSetter, TRIGGER_MODE_OPTIONS, TYPE_OPTIONS, type JobFormFieldsProps, type JobType, type TriggerMode } from '../job-form-model.js';
import { JobFormCronFields } from './JobFormCronFields.js';

/** The command, how it is triggered, and the fields of the chosen type (cron expression, startup delay, once moment). */
export function JobFormScheduleFields({ values, change, errors }: JobFormFieldsProps): React.ReactElement {
  // Shared with the dashboard rather than reimplemented. This version covered two shapes and
  // rendered a list of hours as `Daily at 10,19:00`, which is not a time.
  const cronHint = values.type === 'cron' && values.schedule.trim() && !errors?.schedule
    ? describeCron(values.schedule)
    : null;
  return (
    <VerticalStack gap="gap-4">
      <FieldSelect
        label="Type"
        value={values.type}
        onChange={v => change({ type: v as JobType })}
        options={TYPE_OPTIONS}
        helpText={values.type === 'manual' ? MANUAL_TYPE_HINT : undefined}
      />

      <FieldText label="Command" value={values.command} onChange={command => change({ command })} placeholder="node script.js" error={errors?.command} required />
      <FieldText label="Working directory" value={values.cwd} onChange={cwd => change({ cwd })} placeholder="/optional/path" />

      <FieldSelect
        label="Trigger mode"
        value={values.triggerMode}
        onChange={v => change({ triggerMode: v as TriggerMode })}
        options={TRIGGER_MODE_OPTIONS}
      />

      {values.type === 'cron' && (
        <JobFormCronFields
          schedule={values.schedule}
          onScheduleChange={schedule => change({ schedule })}
          scheduleError={errors?.schedule}
          scheduleHint={cronHint}
          activePeriod={values.activePeriod}
          onActivePeriodChange={activePeriod => change({ activePeriod })}
          activePeriodError={errors?.activePeriod}
        />
      )}

      {values.type === 'startup' && (
        <FieldNumber label="Delay (seconds)" value={values.delaySeconds} onChange={numericSetter(delaySeconds => change({ delaySeconds }))} min={0} />
      )}

      {values.type === 'once' && (
        <FieldDateTime
          label="Run at"
          description="The single moment this job fires."
          value={values.onceMoment}
          onChange={onceMoment => change({ onceMoment })}
          minDate={new Date()}
          error={errors?.onceMoment}
          required
        />
      )}
    </VerticalStack>
  );
}
