"use client";

import {
  CATEGORIES,
  CONDITIONS,
  TOOL_LIMITS,
  type Category,
  type Condition,
} from "@convex/lib/domain";
import { checkToolText, type ToolTextErrors } from "@convex/lib/toolRules";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { errorMessage } from "@/lib/errors";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/labels";

export type ToolValues = {
  name: string;
  category: Category;
  condition: Condition;
  description: string;
};

const EMPTY: ToolValues = {
  name: "",
  category: "power-tools",
  condition: "good",
  description: "",
};

export function ToolForm({
  initial = EMPTY,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: ToolValues;
  submitLabel: string;
  onSubmit: (values: ToolValues) => Promise<void>;
  onCancel: () => void;
}) {
  const id = useId();
  const [errors, setErrors] = useState<ToolTextErrors>({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  // The button that opened this form is replaced by it, so focus would fall
  // to the page. Start in the first field instead.
  const nameField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    nameField.current?.focus();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const values: ToolValues = {
      name: String(data.get("name")),
      category: CATEGORIES.find((c) => c === data.get("category")) ?? "other",
      condition: CONDITIONS.find((c) => c === data.get("condition")) ?? "good",
      description: String(data.get("description")),
    };

    // The same rules the server enforces, so mistakes show up beside the field.
    const found = checkToolText(values);
    setErrors(found);
    setFormError("");
    const firstBad = found.name ? "name" : found.description ? "description" : null;
    if (firstBad) {
      const field = form.elements.namedItem(firstBad);
      if (field instanceof HTMLElement) field.focus();
      return;
    }

    setSaving(true);
    try {
      await onSubmit(values);
    } catch (error) {
      setFormError(errorMessage(error));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="bay gap-4">
      <div>
        <label htmlFor={`${id}-name`} className="field-label">
          Name
        </label>
        <input
          ref={nameField}
          id={`${id}-name`}
          name="name"
          type="text"
          defaultValue={initial.name}
          autoComplete="off"
          placeholder="Cordless drill…"
          className="field"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? `${id}-name-error` : undefined}
        />
        {errors.name ? (
          <p id={`${id}-name-error`} className="field-error">
            {errors.name}
          </p>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-category`} className="field-label">
            Category
          </label>
          <select
            id={`${id}-category`}
            name="category"
            defaultValue={initial.category}
            className="field"
          >
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-condition`} className="field-label">
            Condition
          </label>
          <select
            id={`${id}-condition`}
            name="condition"
            defaultValue={initial.condition}
            className="field"
          >
            {CONDITIONS.map((condition) => (
              <option key={condition} value={condition}>
                {CONDITION_LABELS[condition]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor={`${id}-description`} className="field-label">
          Short description
        </label>
        <textarea
          id={`${id}-description`}
          name="description"
          rows={3}
          defaultValue={initial.description}
          placeholder="What it is, what comes with it, anything to know…"
          className="field"
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={`${id}-description-hint${
            errors.description ? ` ${id}-description-error` : ""
          }`}
        />
        <p id={`${id}-description-hint`} className="field-hint">
          {TOOL_LIMITS.descriptionMin} to {TOOL_LIMITS.descriptionMax}{" "}
          characters.
        </p>
        {errors.description ? (
          <p id={`${id}-description-error`} className="field-error">
            {errors.description}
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
          {saving ? "Saving…" : submitLabel}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
