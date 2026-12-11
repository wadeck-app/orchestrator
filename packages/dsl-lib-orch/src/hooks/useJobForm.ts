import React, { useState } from 'react';
import { getErrorMessage, type Job, type JobFormPayload } from '../types.js';
import { initialJobFormValues, progressFormState, wasConfigured, type FormErrors, type JobFormChange, type JobFormValues } from '../job-form-model.js';
import { validateJobForm } from '../job-form-validate.js';
import { buildJobPayload } from '../job-form-payload.js';

/** The collapsible sections of the form; collapsed unless the job already has something in them. */
export interface JobFormSections {
  advanced: boolean;
  limits: boolean;
  progress: boolean;
}

export interface UseJobFormArgs {
  initial?: Partial<Job>;
  onSubmit: (data: JobFormPayload) => Promise<void>;
}

export interface UseJobForm {
  /** The id is the registry key, set once at creation: the edit route ignores the body's. */
  isCreating: boolean;
  values: JobFormValues;
  change: (change: JobFormChange) => void;
  sections: JobFormSections;
  setSection: (name: keyof JobFormSections, open: boolean) => void;
  errors: FormErrors | undefined;
  /** Kept apart from `errors`, which is per-field: a rejected save is about the request, so it survives until the next attempt. */
  submitError: string | null;
  loading: boolean;
  handleSubmit: (e: React.FormEvent) => Promise<void>;
}

/** The form's state, its validation and its submit. The view only reads and calls `change`. */
export function useJobForm({ initial, onSubmit }: UseJobFormArgs): UseJobForm {
  const isCreating = initial?.id === undefined;
  const [values, setValues] = useState(() => initialJobFormValues(initial));
  const [sections, setSections] = useState<JobFormSections>(() => ({
    advanced: false,
    // Collapsed unless the job already has limits: most jobs run on the defaults and the section is long.
    limits: wasConfigured(initial?.resourceLimits),
    // Collapsed unless the job already has a setting other than the default.
    progress: progressFormState(initial?.progress).mode !== 'auto',
  }));
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<FormErrors>();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const change = (c: JobFormChange): void => {
    setValues(prev => ({ ...prev, ...(typeof c === 'function' ? c(prev) : c) }));
  };
  const setSection = (name: keyof JobFormSections, open: boolean): void => {
    setSections(prev => ({ ...prev, [name]: open }));
  };

  const validate = (): boolean => {
    const result = validateJobForm(values, initial, isCreating);
    // A section left collapsed opens, or the refusal inside it would be invisible.
    setSections(prev => ({
      advanced: prev.advanced || result.openAdvanced,
      limits: prev.limits || result.openLimits,
      progress: prev.progress || result.openProgress,
    }));
    setErrors(result.errors);
    return Object.keys(result.errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!validate()) {
      return;
    }
    setLoading(true);
    try {
      const data = buildJobPayload(values, initial, isCreating);
      setSubmitError(null);
      await onSubmit(data);
    } catch (err) {
      // For a caller that awaits the save itself. It is NOT what fixed the reported "Save does
      // nothing": under the DSL the brain owns the HTTP call, so this onSubmit never rejects and
      // this branch never runs. That failure is swallowed in dsl-renderer's useBrains, where the
      // only call site of runBrain ends in `.catch(console.error)` with no channel back to the page.
      // Kept because a direct consumer passing a rejecting onSubmit deserves to see why.
      setSubmitError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return { isCreating, values, change, sections, setSection, errors, submitError, loading, handleSubmit };
}
