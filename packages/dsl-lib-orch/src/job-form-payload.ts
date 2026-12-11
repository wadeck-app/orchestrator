import type { Job, JobFormPayload, LivenessConfig, UnsettableJobField } from './types.js';
import { limitsFromInputs } from './resource-limits.js';
import { restartFromInputs } from './restart-policy.js';
import { parseProgressOptions, periodToPayload, wasConfigured, type JobFormValues } from './job-form-model.js';

/** The liveness setting as the daemon wants it; `null` is "no liveness check". */
function livenessPayload(v: JobFormValues): LivenessConfig | null {
  if (v.livenessStrategy === 'none') {
    return null;
  }
  const liveness: LivenessConfig = { strategy: v.livenessStrategy };
  if (v.livenessStrategy === 'portFile' && v.livenessPort.trim()) {
    liveness.portFile = v.livenessPort.trim();
  }
  if (v.livenessStrategy === 'command' && v.livenessCommand.trim()) {
    liveness.command = v.livenessCommand.trim();
    // Empty is the daemon's default, which is what leaving the key out means. Validation has checked the range.
    if (v.livenessTimeout.trim() !== '') {
      liveness.timeoutSeconds = Number(v.livenessTimeout);
    }
  }
  return liveness;
}

/**
 * The body of the save, from validated values. Assumes validateJobForm() found nothing.
 *
 * An edit is a PATCH, so leaving a key out means "keep what you have". Emptying a field and
 * saving therefore used to do nothing at all: no error, and the old value still in place.
 * Naming the field in `unset` is the only way to say "clear it".
 */
export function buildJobPayload(v: JobFormValues, initial: Partial<Job> | undefined, isCreating: boolean): JobFormPayload {
  const data: JobFormPayload = { label: v.label.trim(), type: v.type, command: v.command.trim(), triggerMode: v.triggerMode };
  // A manual job is never caught up, and the daemon refuses the field on it.
  if (v.type !== 'manual') {
    data.missedFiring = v.missedFiring;
  }
  // Only on create: the edit route reads the id from the URL, so sending it would let a body and
  // a path disagree about which job is being written.
  if (isCreating) {
    data.id = v.jobId.trim();
  }

  /*
   * Called from the branch where the field is NOT going into the body, so a field can never end
   * up in both - registry.edit() rejects that outright. Nothing to clear when creating, and
   * required fields never reach this: validation stops the submit first.
   */
  const unset: UnsettableJobField[] = [];
  const clearIfWasConfigured = (field: UnsettableJobField, previous: unknown): void => {
    if (!isCreating && wasConfigured(previous)) {
      unset.push(field);
    }
  };

  if (v.description.trim()) {
    data.description = v.description.trim();
  }
  else {
    clearIfWasConfigured('description', initial?.description);
  }
  if (v.cwd.trim()) {
    data.cwd = v.cwd.trim();
  }
  else {
    clearIfWasConfigured('cwd', initial?.cwd);
  }
  if (v.type === 'cron' && v.schedule.trim()) {
    data.schedule = v.schedule.trim();
  }
  if (v.type === 'cron') {
    const period = periodToPayload(v.activePeriod);
    Object.assign(data, period);
    // An edit is a PATCH, so an omitted key means "leave it alone". Clearing the period has to
    // travel as an unset or the job keeps the window the user just removed.
    if (period.activeFrom === undefined) {
      clearIfWasConfigured('activeFrom', initial?.activeFrom);
    }
    if (period.activeUntil === undefined) {
      clearIfWasConfigured('activeUntil', initial?.activeUntil);
    }
  } else {
    // Switching away from cron takes the field off the form, so the window must go with it rather
    // than linger on a job whose type has no use for it.
    clearIfWasConfigured('activeFrom', initial?.activeFrom);
    clearIfWasConfigured('activeUntil', initial?.activeUntil);
  }
  if (v.type === 'startup') {
    data.delaySeconds = v.delaySeconds;
  }
  // Switching the type takes this field off the form. Without this the patch keeps a delay that
  // now belongs to no type, and `orch show` still reports it.
  else {
    clearIfWasConfigured('delaySeconds', initial?.delaySeconds);
  }
  /*
   * A once job fires at `scheduledAt + delayMs`, so an absolute moment has to be sent as BOTH.
   *
   * Re-stamping scheduledAt is the load-bearing half. On an edit the stored scheduledAt is the
   * job's original creation time, so sending a delayMs measured from now while leaving it alone
   * would make the daemon fire at `originalScheduledAt + newDelayMs` -- days away from the moment
   * the user picked, silently. Both fields move together or neither means anything.
   *
   * Validation guarantees a future moment, so delayMs is a positive integer here.
   */
  if (v.type === 'once' && v.onceMoment !== null) {
    const now = Date.now();
    data.scheduledAt = new Date(now).toISOString();
    data.delayMs = v.onceMoment.getTime() - now;
  }

  data.liveness = livenessPayload(v);

  // timeout. 0 is a value (no timeout), so only an emptied box means "not set".
  if (v.timeoutSeconds !== '') {
    data.timeoutSeconds = v.timeoutSeconds;
  }
  else {
    clearIfWasConfigured('timeoutSeconds', initial?.timeoutSeconds);
  }

  // Concurrency limit. Empty is no limit, so an emptied box clears a limit that was set.
  if (v.maxConcurrency !== '') {
    data.maxConcurrency = v.maxConcurrency;
  }
  else {
    clearIfWasConfigured('maxConcurrency', initial?.maxConcurrency);
  }

  const validPairs = v.exitCodePairs.filter(p => p.key.trim() && p.value.trim());
  if (validPairs.length > 0) {
    data.onExitCode = Object.fromEntries(validPairs.map(p => [p.key.trim(), p.value.trim()]));
  } else {
    clearIfWasConfigured('onExitCode', initial?.onExitCode);
  }

  const validEnv = v.envPairs.filter(p => p.key.trim());
  if (validEnv.length > 0) {
    data.env = Object.fromEntries(validEnv.map(p => [p.key.trim(), p.value]));
  } else {
    clearIfWasConfigured('env', initial?.env);
  }

  const tags = v.tagInput.split(',').map(t => t.trim()).filter(Boolean);
  if (tags.length > 0) {
    data.tags = tags;
  }
  else {
    clearIfWasConfigured('tags', initial?.tags);
  }

  // v3 fields. Emptying these was a silent no-op until the daemon accepted them in `unset`.
  if (v.dependsOn.trim()) {
    data.dependsOn = v.dependsOn.trim();
  }
  else {
    clearIfWasConfigured('dependsOn', initial?.dependsOn);
  }
  // These two carry their "off" state in a value the daemon keeps -- 0 and false are values, not
  // emptiness -- so the previous state is narrowed to what the form treats as configured.
  // Otherwise a job saved twice with the SLA already at 0 would send a pointless unset each time.
  if (v.slaWindowMinutes > 0) {
    data.slaWindowMinutes = v.slaWindowMinutes;
  }
  else {
    clearIfWasConfigured('slaWindowMinutes', initial?.slaWindowMinutes || undefined);
  }
  // Unticking the box has to remove the flag; omitting it would leave dry-run enabled.
  if (v.dryRunSupported) {
    data.dryRunSupported = true;
  }
  else {
    clearIfWasConfigured('dryRunSupported', initial?.dryRunSupported || undefined);
  }

  // Resource limits travel as one object. Boxes left empty are not sent (the daemon's defaults apply), and
  // emptying all of them is how a stored object is cleared.
  const limits = limitsFromInputs(v.limitInputs);
  if (Object.keys(limits).length > 0) {
    data.resourceLimits = limits;
  }
  else {
    clearIfWasConfigured('resourceLimits', initial?.resourceLimits);
  }

  // Progress. 'auto' is the absence of the key, so going back to it is an unset, like any emptied field.
  const progressParsed = parseProgressOptions(v.progressMode, v.progressOptions);
  if (v.progressMode === 'auto') {
    clearIfWasConfigured('progress', initial?.progress);
  }
  else if (progressParsed.ok) {
    data.progress = progressParsed.value === undefined ? v.progressMode : { strategy: v.progressMode, options: progressParsed.value };
  }

  // Restart policy. Off is the absence of the key (a stored false is already off), so switching it off is an unset.
  if (v.restart.enabled) {
    data.restartOnExit = restartFromInputs(v.restart.inputs, v.restart.strategyExplicit);
  }
  else {
    clearIfWasConfigured('restartOnExit', initial?.restartOnExit || undefined);
  }

  // Only when there is something to clear: an empty array would still reach the daemon and read
  // as an edit that clears nothing.
  if (unset.length > 0) {
    data.unset = unset;
  }
  return data;
}
