import React from 'react';
import { Card, FieldSelect, FieldText, Text, VerticalStack, type FieldSelectOption } from '@wadeck-app/dsl-ui';
import {
  ENFORCE_EXPLANATIONS, ENFORCE_LABELS, RESOURCE_DEFAULTS, type ResourceLimitErrors, type ResourceLimitInputs,
} from '../resource-limits.js';
import type { ResourceEnforce } from '../types.js';

export interface ResourceLimitsFieldsProps {
  inputs: ResourceLimitInputs;
  onChange: (next: ResourceLimitInputs) => void;
  errors: ResourceLimitErrors;
}

const ENFORCE_OPTIONS: FieldSelectOption[] = (Object.keys(ENFORCE_LABELS) as ResourceEnforce[]).map(value => ({ value, label: ENFORCE_LABELS[value] }));

interface NumberFieldSpec {
  key: 'hardFactor' | 'softFactor' | 'sustainSeconds' | 'sampleSeconds' | 'maxCpuPct' | 'maxRamMb';
  label: string;
  hint: string;
  placeholder?: string;
}

// @formatter:off
const NUMBER_FIELDS: NumberFieldSpec[] = [
  { key: 'hardFactor',     label: 'Hard factor',            hint: "A run is ended (or only reported, in warn mode) when it stays above the job's baseline times this. Greater than 1, at most 100.", placeholder: String(RESOURCE_DEFAULTS.hardFactor) },
  { key: 'softFactor',     label: 'Soft factor',            hint: 'Above the baseline times this the run is only flagged. Greater than 1 and below the hard factor.',                              placeholder: String(RESOURCE_DEFAULTS.softFactor) },
  { key: 'sustainSeconds', label: 'Sustain time (seconds)', hint: 'How long a run must stay over the hard limit before the monitor acts. Whole seconds, 2 to 3600.',                              placeholder: String(RESOURCE_DEFAULTS.sustainSeconds) },
  { key: 'sampleSeconds',  label: 'Sample every (s)',       hint: "How often the monitor measures a run's CPU and RAM. Whole seconds, 2 to 300.",                                                 placeholder: String(RESOURCE_DEFAULTS.sampleSeconds) },
  { key: 'maxCpuPct',      label: 'Max CPU (%)',            hint: 'An absolute CPU ceiling, instead of one derived from the baseline. Greater than 0. Empty means derived.' },
  { key: 'maxRamMb',       label: 'Max RAM (MB)',           hint: 'An absolute RAM ceiling, instead of one derived from the baseline. Greater than 0. Empty means derived.' },
];
// @formatter:on

/**
 * The fields of a job's resource limits. The numbers are FieldText with type="number" and step="any" rather than dsl-ui's
 * FieldNumber, which has neither a step (a factor of 1.5 is refused by the browser's own validation at the default step
 * of 1) nor a placeholder (the daemon's defaults are shown there, so an empty box says what applies).
 */
export function ResourceLimitsFields({ inputs, onChange, errors }: ResourceLimitsFieldsProps): React.ReactElement {
  return (
    <Card padding="sm" shadow={false}>
      <VerticalStack gap="gap-4">
        <Text tone="muted" size="xs" text="Every box is optional: an empty one takes the default shown in it." />
        <FieldSelect
          label="Enforcement"
          value={inputs.enforce}
          onChange={v => onChange({ ...inputs, enforce: v as ResourceEnforce })}
          options={ENFORCE_OPTIONS}
          helpText={ENFORCE_EXPLANATIONS[inputs.enforce]}
        />
        {NUMBER_FIELDS.map(field => (
          <FieldText
            key={field.key}
            id={`resource-${field.key}`}
            type="number"
            step="any"
            label={field.label}
            value={inputs[field.key]}
            placeholder={field.placeholder}
            helpText={field.hint}
            error={errors[field.key]}
            onChange={v => onChange({ ...inputs, [field.key]: v })}
          />
        ))}
      </VerticalStack>
    </Card>
  );
}
