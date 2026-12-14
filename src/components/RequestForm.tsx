"use client";

import { checkLoanDates, loanDateBounds, type LoanDateErrors } from "@convex/lib/loanRules";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { errorMessage } from "@/lib/errors";

// The two date fields of a loan request. The native date inputs get min and
// max from the same rules the server enforces; the server still checks them.
// "Today" is UTC, like on the server, so the limits agree near midnight.
export function RequestForm({
  toolName,
  onSubmit,
  onCancel,
}: {
  toolName: string;
  onSubmit: (dates: { startDate: string; endDate: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const id = useId();
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [errors, setErrors] = useState<LoanDateErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const firstField = useRef<HTMLInputElement>(null);
  const bounds = loanDateBounds(today, startDate);

  // The button that opened the form is gone, so focus starts in the form.
  useEffect(() => {
    firstField.current?.focus();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const found = checkLoanDates({ startDate, endDate }, today);
    setErrors(found);
    setFormError("");
    const firstBad = found.startDate ? "startDate" : found.endDate ? "endDate" : null;
    if (firstBad) {
      const field = form.elements.namedItem(firstBad);
      if (field instanceof HTMLElement) field.focus();
      return;
    }

    setSaving(true);
    try {
      await onSubmit({ startDate, endDate });
    } catch (error) {
      setFormError(errorMessage(error));
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label={`Request ${toolName}`}
      className="grid gap-3 border-t border-line pt-3"
    >
      <div>
        <label htmlFor={`${id}-start`} className="field-label">
          First day
        </label>
        <input
          ref={firstField}
          id={`${id}-start`}
          name="startDate"
          type="date"
          value={startDate}
          min={bounds.minStart}
          max={bounds.maxStart}
          onChange={(event) => setStartDate(event.target.value)}
          className="field"
          aria-invalid={errors.startDate ? true : undefined}
          aria-describedby={errors.startDate ? `${id}-start-error` : undefined}
        />
        {errors.startDate ? (
          <p id={`${id}-start-error`} className="field-error">
            {errors.startDate}
          </p>
        ) : null}
      </div>
      <div>
        <label htmlFor={`${id}-end`} className="field-label">
          Last day
        </label>
        <input
          id={`${id}-end`}
          name="endDate"
          type="date"
          value={endDate}
          min={startDate || bounds.minStart}
          max={bounds.maxEnd}
          onChange={(event) => setEndDate(event.target.value)}
          className="field"
          aria-invalid={errors.endDate ? true : undefined}
          aria-describedby={`${id}-end-hint${errors.endDate ? ` ${id}-end-error` : ""}`}
        />
        <p id={`${id}-end-hint`} className="field-hint">
          Both days count. Up to 30 days.
        </p>
        {errors.endDate ? (
          <p id={`${id}-end-error`} className="field-error">
            {errors.endDate}
          </p>
        ) : null}
      </div>

      {formError ? (
        <p role="alert" className="field-error">
          {formError}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Sending…" : "Request tool"}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>
          Cancel<span className="sr-only"> request for {toolName}</span>
        </button>
      </div>
    </form>
  );
}
