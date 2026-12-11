import { DESCRIPTION_MAX_LENGTH, type Job } from './types.js';
import { limitsFromInputs, validateResourceLimitFields } from './resource-limits.js';
import { retryConflictMessage, validateRestartInputs } from './restart-policy.js';
import { livenessTimeoutError } from './liveness-timeout.js';
import { MAX_ID_LENGTH, parseCron, parseProgressOptions, type FormErrors, type JobFormValues } from './job-form-model.js';

/** What validating the form found, and which collapsed sections hold a refusal and must open. */
export interface JobFormValidation {
  errors: FormErrors;
  openLimits: boolean;
  openProgress: boolean;
  openAdvanced: boolean;
}

/** The refusals of the form, by field. Pure: the caller shows the errors and opens the sections. */
export function validateJobForm(values: JobFormValues, initial: Partial<Job> | undefined, isCreating: boolean): JobFormValidation {
  const e: FormErrors = {};
  let openLimits = false;
  let openProgress = false;
  let openAdvanced = false;
  if (isCreating) {
    if (!values.jobId.trim()) {
      e.id = 'Id is required';
    } else if (values.jobId.trim().length > MAX_ID_LENGTH) {
      e.id = `Id must be ${MAX_ID_LENGTH} characters or fewer`;
    }
  }
  if (values.type === 'once') {
    // Said here rather than let the save come back as a 500 carrying the registry's wording: the
    // daemon refuses delayMs <= 0, and a moment in the past cannot produce a positive one.
    if (values.onceMoment === null) {
      e.onceMoment = 'A moment is required';
    } else if (values.onceMoment.getTime() <= Date.now()) {
      e.onceMoment = 'The moment must be in the future';
    }
  }
  // The daemon refuses a window that can never fire. Named here so the message points at the field
  // rather than arriving as a 500 from the registry.
  if (values.type === 'cron' && values.activePeriod.from && values.activePeriod.to
      && values.activePeriod.to.getTime() <= values.activePeriod.from.getTime()) {
    e.activePeriod = 'The end of the period must be after its start';
  }
  if (!values.label.trim()) {
    e.label = 'Label is required';
  }
  if (!values.command.trim()) {
    e.command = 'Command is required';
  }
  // The daemon refuses it too, but its sentence would come back through a channel the form may not
  // display. Counted on the trimmed text, which is what the daemon stores and measures.
  const descriptionLength = values.description.trim().length;
  if (descriptionLength > DESCRIPTION_MAX_LENGTH) {
    e.description = `The description is ${descriptionLength} characters long; the limit is ${DESCRIPTION_MAX_LENGTH}. Shorten it by ${descriptionLength - DESCRIPTION_MAX_LENGTH}.`;
  }
  if (values.type === 'cron') {
    const cronErr = parseCron(values.schedule);
    if (cronErr) {
      e.schedule = cronErr;
    }
    else if (!values.schedule.trim()) {
      e.schedule = 'Schedule is required for cron jobs';
    }
  }
  // Same rules as the daemon, by field. A section left collapsed opens, or the refusal would be invisible.
  const limitErrors = validateResourceLimitFields(limitsFromInputs(values.limitInputs));
  if (Object.keys(limitErrors).length > 0) {
    e.resourceLimits = limitErrors;
    openLimits = true;
  }
  const progressParsed = parseProgressOptions(values.progressMode, values.progressOptions);
  if (!progressParsed.ok) {
    e.progressOptions = progressParsed.error;
    openProgress = true;
  }
  // The Advanced section starts collapsed, so a refusal inside it opens it. Only for the strategy that has the box.
  const livenessTimeoutProblem = values.livenessStrategy === 'command' ? livenessTimeoutError(values.livenessTimeout) : null;
  if (livenessTimeoutProblem !== null) {
    e.livenessTimeout = livenessTimeoutProblem;
    openAdvanced = true;
  }
  if (values.restart.enabled) {
    // The daemon refuses both, in these words. Said here so the field that is wrong is named before the request.
    const restartErrors = validateRestartInputs(values.restart.inputs, values.restart.strategyExplicit);
    if (Object.keys(restartErrors).length > 0) {
      e.restart = restartErrors;
    }
    const conflict = retryConflictMessage(initial ?? {});
    if (conflict !== null) {
      e.restartConflict = conflict;
    }
  }
  return { errors: e, openLimits, openProgress, openAdvanced };
}
