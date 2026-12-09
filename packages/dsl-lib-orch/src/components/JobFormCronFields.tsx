import React, { useState } from 'react';
import { ChipButton, CronBuilder, FieldDateRange, FieldText, HorizontalStack, IconButton, VerticalStack, type DateRange } from '@wadeck-app/dsl-ui';

/*
 * "Active for three weeks" as one click. Days rather than a duration string, because the form deals
 * in dates and the daemon takes timestamps - parsing "3w" here would only reintroduce a unit to get
 * wrong.
 */
// @formatter:off
const ACTIVE_PERIOD_PRESETS = [
  { label: '1 week',   days: 7   },
  { label: '2 weeks',  days: 14  },
  { label: '3 weeks',  days: 21  },
  { label: '1 month',  days: 30  },
  { label: '3 months', days: 90  },
] as const;

const CRON_TEMPLATES = [
  { label: 'Every 5 min',    value: '*/5 * * * *'  },
  { label: 'Every hour',     value: '0 * * * *'    },
  { label: 'Daily midnight', value: '0 0 * * *'    },
  { label: 'Weekdays 9am',   value: '0 9 * * 1-5'  },
  { label: '1st of month',   value: '0 9 1 * *'    },
] as const;
// @formatter:on

export interface JobFormCronFieldsProps {
  schedule: string;
  onScheduleChange: (schedule: string) => void;
  /** The refusal of the expression. */
  scheduleError?: string;
  /** The expression in words, shown under the box while it is valid. */
  scheduleHint?: string | null;
  activePeriod: DateRange;
  onActivePeriodChange: (period: DateRange) => void;
  activePeriodError?: string;
}

/**
 * A period of `days`, measured from `from` when one is already chosen and from today otherwise.
 *
 * Measuring from the existing start is what makes "active from 1 March" + "3 weeks" mean the three
 * weeks after 1 March rather than the three weeks after today.
 */
function periodFromNow(days: number, from: Date | null): DateRange {
  const start = from ?? new Date();
  const end = new Date(start.getTime() + days * 86_400_000);
  return { from: start, to: end };
}

/** The fields only a cron job has: the expression (with builder and templates) and the active period (with presets). */
export function JobFormCronFields({
  schedule, onScheduleChange, scheduleError, scheduleHint, activePeriod, onActivePeriodChange, activePeriodError,
}: JobFormCronFieldsProps): React.ReactElement {
  const [showBuilder, setShowBuilder] = useState(false);
  const hasPeriod = activePeriod.from !== null || activePeriod.to !== null;
  return (
    <VerticalStack gap="gap-2">
      <HorizontalStack columns={[{ min: 8, max: 1, unit: 'fr' }, { min: 2.375, max: 2.375 }]} gap="gap-2" align="items-end">
        <FieldText
          label="Schedule (cron expression)"
          value={schedule}
          onChange={onScheduleChange}
          placeholder="*/5 * * * *"
          error={scheduleError}
          helpText={scheduleHint ?? undefined}
        />
        <IconButton type="button" onClick={() => setShowBuilder(v => !v)} aria-label="Open cron builder" icon="Wand2" size="icon-field" variant="secondary" />
      </HorizontalStack>
      {showBuilder && (
        <CronBuilder value={schedule} onChange={v => { onScheduleChange(v); setShowBuilder(false); }} onClose={() => setShowBuilder(false)} />
      )}
      <HorizontalStack gap="gap-1" wrap>
        {CRON_TEMPLATES.map(t => (
          <ChipButton key={t.value} shape="square" onClick={() => onScheduleChange(t.value)}>{t.label}</ChipButton>
        ))}
      </HorizontalStack>

      {/* The active period: a period IS a range, and FieldDateRange exists for exactly this. The presets are what
          "active for three weeks" looks like as one click, the same kind of choice as the cron templates above. */}
      <FieldDateRange
        label="Active period (optional)"
        description="Leave empty to run indefinitely. A start in the future is allowed - the job waits. At the end the job is disabled, not deleted."
        value={activePeriod}
        onChange={onActivePeriodChange}
        error={activePeriodError}
      />
      <HorizontalStack gap="gap-1" wrap>
        {ACTIVE_PERIOD_PRESETS.map(p => (
          <ChipButton key={p.label} shape="square" onClick={() => onActivePeriodChange(periodFromNow(p.days, activePeriod.from))}>{p.label}</ChipButton>
        ))}
        {hasPeriod && <ChipButton shape="square" onClick={() => onActivePeriodChange({ from: null, to: null })}>Clear</ChipButton>}
      </HorizontalStack>
    </VerticalStack>
  );
}
