import type { DateRange, FieldSelectOption } from '@wadeck-app/dsl-ui';
import { getErrorMessage, type Job, type LivenessStrategy, type MissedFiring } from './types.js';
import { inputsFromLimits, type ResourceLimitErrors, type ResourceLimitInputs } from './resource-limits.js';
import { PROGRESS_MODES, progressModeOf } from './progress-modes.js';
import { inputsFromRestart, type RestartFieldErrors, type RestartFormState } from './restart-policy.js';
import type { KeyValueRow } from './components/KeyValueRowsField.js';

// @formatter:off
// Option lists for the selects. Hoisted out of the render so each is declared once and the selects read as data.
// Typed, not `as const`: FieldSelect takes a mutable FieldSelectOption[], and a readonly
// tuple cannot be assigned to it.
export const TYPE_OPTIONS: FieldSelectOption[] = [
  { value: 'cron',    label: 'Cron' },
  { value: 'startup', label: 'Startup' },
  { value: 'once',    label: 'Once' },
  { value: 'manual',  label: 'Manual' },
];

// Under the picker when `manual` is chosen: the one type with nothing to configure on the form's schedule side.
export const MANUAL_TYPE_HINT = 'Never scheduled: runs only when you press Trigger (or call the API / orch trigger).';

export const TRIGGER_MODE_OPTIONS: FieldSelectOption[] = [
  { value: 'fire-and-forget', label: 'Fire and forget' },
  { value: 'wait',            label: 'Wait for completion' },
];

export const MISSED_FIRING_OPTIONS: FieldSelectOption[] = [
  { value: 'skip',     label: 'Skip (default)' },
  { value: 'catch-up', label: 'Catch-up (run immediately after restart)' },
];

export const LIVENESS_OPTIONS: FieldSelectOption[] = [
  { value: 'none',     label: 'None' },
  { value: 'portFile', label: 'Port file' },
  { value: 'pidFile',  label: 'PID file' },
  { value: 'command',  label: 'Command' },
];

export const PROGRESS_MODE_OPTIONS: FieldSelectOption[] = PROGRESS_MODES.map(m => ({ value: m.id, label: m.label }));
// @formatter:on

export type JobType = Job['type'];
export type TriggerMode = Job['triggerMode'];

export interface FormErrors {
  id?: string;
  label?: string;
  description?: string;
  command?: string;
  schedule?: string;
  onceMoment?: string;
  activePeriod?: string;
  resourceLimits?: ResourceLimitErrors;
  progressOptions?: string;
  restart?: RestartFieldErrors;
  restartConflict?: string;
  livenessTimeout?: string;
}

/** Every field of the form as the user sees it (text boxes as typed, so an emptied box stays empty). */
export interface JobFormValues {
  jobId: string;
  label: string;
  description: string;
  type: JobType;
  command: string;
  cwd: string;
  triggerMode: TriggerMode;
  schedule: string;
  delaySeconds: number;
  /**
   * A `once` job's firing as an absolute moment, which is how a user decides it: "tomorrow at 09:00",
   * not "in 75600 seconds". The daemon stores `scheduledAt + delayMs`, and the conversion happens on
   * submit (see job-form-payload.ts).
   */
  onceMoment: Date | null;
  missedFiring: MissedFiring;
  // '' is "not set" (the daemon's default applies); 0 is "no timeout". They must stay distinct.
  timeoutSeconds: number | '';
  // '' is no limit, which is also what an absent field means.
  maxConcurrency: number | '';
  activePeriod: DateRange;
  limitInputs: ResourceLimitInputs;
  progressMode: string;
  progressOptions: string;
  // The restart policy: the switch and the boxes as typed.
  restart: RestartFormState;
  livenessStrategy: LivenessStrategy;
  livenessPort: string;
  livenessCommand: string;
  livenessTimeout: string;
  exitCodePairs: KeyValueRow[];
  envPairs: KeyValueRow[];
  tagInput: string;
  dependsOn: string;
  slaWindowMinutes: number;
  dryRunSupported: boolean;
}

/** A change to the form: some fields, or a function of the current values for a change that builds on them. */
export type JobFormChange = Partial<JobFormValues> | ((prev: JobFormValues) => Partial<JobFormValues>);

/** What every section of the form reads and writes. */
export interface JobFormFieldsProps {
  values: JobFormValues;
  change: (change: JobFormChange) => void;
  errors?: FormErrors;
}

// registry.ts validateJob() enforces this. Checked here too, so the field that is wrong gets named
// instead of the daemon answering 500 into a channel the page does not display.
export const MAX_ID_LENGTH = 128;

/**
 * Adapts dsl-ui's FieldNumber, whose onChange carries `string | number` so the field can
 * report an emptied input, to a numeric state setter. Empty becomes 0 rather than NaN,
 * which would otherwise reach the daemon as a null timeout.
 */
export function numericSetter(set: (n: number) => void): (v: string | number) => void {
  return v => {
    const n = typeof v === 'number' ? v : Number(v);
    set(Number.isFinite(n) ? n : 0);
  };
}

/**
 * Like numericSetter, but an emptied box stays empty instead of becoming 0.
 *
 * For fields where 0 is a value and not an absence: timeoutSeconds 0 means "no timeout". Folding an
 * emptied box into 0 there would remove the timeout the user never asked to remove.
 */
export function optionalNumericSetter(set: (n: number | '') => void): (v: string | number) => void {
  return v => {
    if (v === '') {
      set('');
      return;
    }
    const n = typeof v === 'number' ? v : Number(v);
    set(Number.isFinite(n) ? n : '');
  };
}

/**
 * Whether the job already stored something in this field. Same rule as registry.ts isEmptyValue(),
 * so "was configured" means the same thing on both sides: 0 and false are values, an empty string
 * or an empty collection is not.
 */
export function wasConfigured(value: unknown): boolean {
  if (value === null || value === undefined || value === '') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === 'object') {
    return Object.keys(value).length > 0;
  }
  return true;
}

/** The window as the daemon wants it: ISO strings, or absent. */
export function periodToPayload(period: DateRange): { activeFrom?: string; activeUntil?: string } {
  return {
    ...(period.from ? { activeFrom: period.from.toISOString() } : {}),
    ...(period.to ? { activeUntil: period.to.toISOString() } : {}),
  };
}

export function parseCron(expr: string): string | null {
  if (!expr.trim()) {
    return null;
  }
  const parts = expr.trim().split(/\s+/);
  if (parts.length < 5 || parts.length > 6) {
    return 'Must have 5 or 6 parts (min hour dom mon dow [year])';
  }
  return null;
}

/** The job's progress setting as the form edits it: a mode and the options as JSON text. */
export function progressFormState(setting: Job['progress']): { mode: string; options: string } {
  if (setting === undefined || setting === null) {
    return { mode: 'auto', options: '' };
  }
  if (typeof setting === 'string') {
    return { mode: setting, options: '' };
  }
  return { mode: setting.strategy, options: setting.options === undefined ? '' : JSON.stringify(setting.options, null, 2) };
}

/** The options text as a value to send; an error says what to fix. Empty text is "no options". */
export function parseProgressOptions(mode: string, text: string): { ok: true; value: Record<string, unknown> | undefined } | { ok: false; error: string } {
  const spec = progressModeOf(mode);
  if (spec?.optionsExample === undefined) {
    return { ok: true, value: undefined };
  }
  if (text.trim() === '') {
    return spec.optionsRequired === true
      ? { ok: false, error: `The ${mode} mode needs options, for example ${spec.optionsExample}` }
      : { ok: true, value: undefined };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { ok: false, error: `The options are not valid JSON (${getErrorMessage(err)}). Example: ${spec.optionsExample}` };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: `The options must be a JSON object, for example ${spec.optionsExample}` };
  }
  return { ok: true, value: parsed as Record<string, unknown> };
}

/** The once moment of a stored job (`scheduledAt + delayMs`), so editing shows the moment it already has. */
function onceMomentOf(initial: Partial<Job> | undefined): Date | null {
  if (initial?.scheduledAt === undefined || initial.delayMs === undefined) {
    return null;
  }
  const base = new Date(initial.scheduledAt).getTime();
  return Number.isFinite(base) ? new Date(base + initial.delayMs) : null;
}

/** The form's starting values: the job's own when editing, the defaults when creating. */
export function initialJobFormValues(initial: Partial<Job> | undefined): JobFormValues {
  const progress = progressFormState(initial?.progress);
  const liveness = initial?.liveness;
  return {
    jobId: '',
    label: initial?.label ?? '',
    description: initial?.description ?? '',
    type: initial?.type ?? 'cron',
    command: initial?.command ?? '',
    cwd: initial?.cwd ?? '',
    triggerMode: initial?.triggerMode ?? 'fire-and-forget',
    schedule: initial?.schedule ?? '',
    delaySeconds: initial?.delaySeconds ?? 0,
    onceMoment: onceMomentOf(initial),
    missedFiring: initial?.missedFiring ?? 'skip',
    timeoutSeconds: initial?.timeoutSeconds ?? 300,
    maxConcurrency: initial?.maxConcurrency ?? '',
    // Seeded from the job so editing shows the window it already has, rather than an empty field that
    // would clear it on save.
    activePeriod: {
      from: initial?.activeFrom ? new Date(initial.activeFrom) : null,
      to: initial?.activeUntil ? new Date(initial.activeUntil) : null,
    },
    limitInputs: inputsFromLimits(initial?.resourceLimits),
    progressMode: progress.mode,
    progressOptions: progress.options,
    // An existing policy is loaded, so a Save that touches nothing sends it back unchanged.
    restart: inputsFromRestart(initial?.restartOnExit),
    livenessStrategy: liveness?.strategy ?? 'none',
    livenessPort: liveness?.portFile ?? '',
    livenessCommand: liveness?.command ?? '',
    // As typed, so an emptied box stays empty (the daemon's default) and a bad value can be shown back.
    livenessTimeout: liveness?.timeoutSeconds === undefined ? '' : String(liveness.timeoutSeconds),
    exitCodePairs: Object.entries(initial?.onExitCode ?? {}).map(([key, value]) => ({ key, value })),
    envPairs: Object.entries(initial?.env ?? {}).map(([key, value]) => ({ key, value })),
    tagInput: (initial?.tags ?? []).join(', '),
    dependsOn: initial?.dependsOn ?? '',
    slaWindowMinutes: initial?.slaWindowMinutes ?? 0,
    dryRunSupported: initial?.dryRunSupported ?? false,
  };
}
