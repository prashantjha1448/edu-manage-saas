"use client";

import { useRef, useState, type FormEvent } from "react";
import { DATA_CONTENT } from "@/config/Data_content";
import {
  BOARD_OPTIONS,
  demoRequestSchema,
  type DemoRequestInput,
} from "@/lib/demoSchema";

type FieldName = keyof DemoRequestInput;

const INITIAL_VALUES: DemoRequestInput = {
  schoolName: "",
  board: "CBSE",
  city: "",
  state: "",
  contactName: "",
  contactDesignation: "Principal / Director",
  contactEmail: "",
  contactPhone: "",
  studentCountEstimate: "",
  message: "",
  companyWebsite: "",
};

export function DemoForm() {
  const [values, setValues] = useState<DemoRequestInput>(INITIAL_VALUES);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitState, setSubmitState] = useState<{
    status: "idle" | "success" | "error";
    message?: string;
    referenceCode?: string;
  }>({ status: "idle" });

  const formRef = useRef<HTMLFormElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);

  const validateSingleField = (name: FieldName, nextValues: DemoRequestInput) => {
    const result = demoRequestSchema.safeParse(nextValues);
    if (result.success) {
      setErrors((prev) => {
        if (!prev[name]) return prev;
        const copy = { ...prev };
        delete copy[name];
        return copy;
      });
      return;
    }

    const match = result.error.issues.find((issue) => issue.path[0] === name);
    setErrors((prev) => {
      const copy = { ...prev };
      if (match) {
        copy[name] = match.message;
      } else {
        delete copy[name];
      }
      return copy;
    });
  };

  const handleChange = (name: FieldName, value: string) => {
    const next = { ...values, [name]: value } as DemoRequestInput;
    setValues(next);
    if (errors[name]) {
      validateSingleField(name, next);
    }
  };

  const handleBlur = (name: FieldName) => {
    if (String(values[name] || "").trim().length > 0 || errors[name]) {
      validateSingleField(name, values);
    }
  };

  const focusFirstError = (fieldErrors: Partial<Record<FieldName, string>>) => {
    const firstKey = Object.keys(fieldErrors)[0];
    if (!firstKey || !formRef.current) return;
    const el = formRef.current.querySelector<HTMLElement>(
      `[name="${firstKey}"]`
    );
    el?.focus();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitState({ status: "idle" });

    const parsed = demoRequestSchema.safeParse(values);
    if (!parsed.success) {
      const nextErrors: Partial<Record<FieldName, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as FieldName;
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setErrors(nextErrors);
      focusFirstError(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);

    try {
      const response = await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await response.json()) as {
        ok?: boolean;
        message?: string;
        referenceCode?: string;
        fieldErrors?: Partial<Record<FieldName, string>>;
      };

      if (!response.ok || !payload.ok) {
        if (payload.fieldErrors) {
          setErrors(payload.fieldErrors);
          focusFirstError(payload.fieldErrors);
        }
        setSubmitState({
          status: "error",
          message:
            payload.message || "Could not send your request. Please try again.",
        });
        statusRef.current?.focus();
        return;
      }

      setValues(INITIAL_VALUES);
      setSubmitState({
        status: "success",
        message: DATA_CONTENT.pages.contact.successBody,
        referenceCode: payload.referenceCode,
      });
      statusRef.current?.focus();
    } catch {
      setSubmitState({
        status: "error",
        message: "Network error while sending request. Please try again.",
      });
      statusRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      ref={formRef}
      action="/api/demo"
      method="POST"
      noValidate
      className="form-stack"
      onSubmit={handleSubmit}
    >
      {submitState.status !== "idle" && (
        <div
          ref={statusRef}
          tabIndex={-1}
          role="status"
          aria-live="polite"
          className={`form-status${submitState.status === "error" ? " error" : ""}`}
        >
          <h2>
            {submitState.status === "success"
              ? DATA_CONTENT.pages.contact.successHeadline
              : "Please check your request"}
          </h2>
          <p>{submitState.message}</p>
          {submitState.referenceCode && (
            <p>
              Reference: <strong>{submitState.referenceCode}</strong>
            </p>
          )}
        </div>
      )}

      {/* Spam honeypot hidden from visual UI and screen readers */}
      <div className="honeypot-wrap" aria-hidden="true">
        <label htmlFor="companyWebsite">Leave this field empty</label>
        <input
          id="companyWebsite"
          name="companyWebsite"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={values.companyWebsite || ""}
          onChange={(e) => handleChange("companyWebsite", e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor="schoolName">School name</label>
        <input
          id="schoolName"
          name="schoolName"
          type="text"
          required
          autoComplete="organization"
          enterKeyHint="next"
          aria-invalid={errors.schoolName ? "true" : undefined}
          aria-describedby={errors.schoolName ? "schoolName-err" : undefined}
          value={values.schoolName}
          onChange={(e) => handleChange("schoolName", e.target.value)}
          onBlur={() => handleBlur("schoolName")}
        />
        {errors.schoolName && (
          <span id="schoolName-err" className="field-error">
            {errors.schoolName}
          </span>
        )}
      </div>

      <div className="field">
        <label htmlFor="board">Education board</label>
        <select
          id="board"
          name="board"
          required
          aria-invalid={errors.board ? "true" : undefined}
          aria-describedby={errors.board ? "board-err" : undefined}
          value={values.board}
          onChange={(e) => handleChange("board", e.target.value)}
        >
          {BOARD_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        {errors.board && (
          <span id="board-err" className="field-error">
            {errors.board}
          </span>
        )}
      </div>

      <div className="field">
        <label htmlFor="city">City</label>
        <input
          id="city"
          name="city"
          type="text"
          required
          autoComplete="address-level2"
          enterKeyHint="next"
          aria-invalid={errors.city ? "true" : undefined}
          aria-describedby={errors.city ? "city-err" : undefined}
          value={values.city}
          onChange={(e) => handleChange("city", e.target.value)}
          onBlur={() => handleBlur("city")}
        />
        {errors.city && (
          <span id="city-err" className="field-error">
            {errors.city}
          </span>
        )}
      </div>

      <div className="field">
        <label htmlFor="state">State or union territory</label>
        <input
          id="state"
          name="state"
          type="text"
          required
          autoComplete="address-level1"
          enterKeyHint="next"
          aria-invalid={errors.state ? "true" : undefined}
          aria-describedby={errors.state ? "state-err" : undefined}
          value={values.state}
          onChange={(e) => handleChange("state", e.target.value)}
          onBlur={() => handleBlur("state")}
        />
        {errors.state && (
          <span id="state-err" className="field-error">
            {errors.state}
          </span>
        )}
      </div>

      <div className="field">
        <label htmlFor="contactName">Your name</label>
        <input
          id="contactName"
          name="contactName"
          type="text"
          required
          autoComplete="name"
          enterKeyHint="next"
          aria-invalid={errors.contactName ? "true" : undefined}
          aria-describedby={errors.contactName ? "contactName-err" : undefined}
          value={values.contactName}
          onChange={(e) => handleChange("contactName", e.target.value)}
          onBlur={() => handleBlur("contactName")}
        />
        {errors.contactName && (
          <span id="contactName-err" className="field-error">
            {errors.contactName}
          </span>
        )}
      </div>

      <div className="field">
        <label htmlFor="contactDesignation">Role at school</label>
        <input
          id="contactDesignation"
          name="contactDesignation"
          type="text"
          required
          autoComplete="organization-title"
          enterKeyHint="next"
          aria-invalid={errors.contactDesignation ? "true" : undefined}
          aria-describedby={
            errors.contactDesignation ? "contactDesignation-err" : undefined
          }
          value={values.contactDesignation}
          onChange={(e) => handleChange("contactDesignation", e.target.value)}
          onBlur={() => handleBlur("contactDesignation")}
        />
        {errors.contactDesignation && (
          <span id="contactDesignation-err" className="field-error">
            {errors.contactDesignation}
          </span>
        )}
      </div>

      <div className="field">
        <label htmlFor="contactEmail">Work email</label>
        <input
          id="contactEmail"
          name="contactEmail"
          type="email"
          required
          autoComplete="email"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="next"
          aria-invalid={errors.contactEmail ? "true" : undefined}
          aria-describedby={errors.contactEmail ? "contactEmail-err" : undefined}
          value={values.contactEmail}
          onChange={(e) => handleChange("contactEmail", e.target.value)}
          onBlur={() => handleBlur("contactEmail")}
        />
        {errors.contactEmail && (
          <span id="contactEmail-err" className="field-error">
            {errors.contactEmail}
          </span>
        )}
      </div>

      <div className="field">
        <label htmlFor="contactPhone">Phone number</label>
        <span id="contactPhone-hint" className="field-hint">
          Include country or area code, at least 10 digits.
        </span>
        <input
          id="contactPhone"
          name="contactPhone"
          type="tel"
          required
          autoComplete="tel"
          inputMode="tel"
          enterKeyHint="next"
          aria-invalid={errors.contactPhone ? "true" : undefined}
          aria-describedby={
            errors.contactPhone
              ? "contactPhone-hint contactPhone-err"
              : "contactPhone-hint"
          }
          value={values.contactPhone}
          onChange={(e) => handleChange("contactPhone", e.target.value)}
          onBlur={() => handleBlur("contactPhone")}
        />
        {errors.contactPhone && (
          <span id="contactPhone-err" className="field-error">
            {errors.contactPhone}
          </span>
        )}
      </div>

      <div className="field">
        <label htmlFor="studentCountEstimate">Approximate number of students (optional)</label>
        <input
          id="studentCountEstimate"
          name="studentCountEstimate"
          type="text"
          inputMode="numeric"
          enterKeyHint="next"
          aria-invalid={errors.studentCountEstimate ? "true" : undefined}
          aria-describedby={
            errors.studentCountEstimate ? "studentCountEstimate-err" : undefined
          }
          value={values.studentCountEstimate || ""}
          onChange={(e) => handleChange("studentCountEstimate", e.target.value)}
          onBlur={() => handleBlur("studentCountEstimate")}
        />
        {errors.studentCountEstimate && (
          <span id="studentCountEstimate-err" className="field-error">
            {errors.studentCountEstimate}
          </span>
        )}
      </div>

      <div className="field">
        <label htmlFor="message">Notes or questions (optional)</label>
        <textarea
          id="message"
          name="message"
          maxLength={1500}
          aria-invalid={errors.message ? "true" : undefined}
          aria-describedby={errors.message ? "message-err" : undefined}
          value={values.message || ""}
          onChange={(e) => handleChange("message", e.target.value)}
          onBlur={() => handleBlur("message")}
        />
        {errors.message && (
          <span id="message-err" className="field-error">
            {errors.message}
          </span>
        )}
      </div>

      <div>
        <button type="submit" className="btn" disabled={submitting}>
          {submitting ? "Sending request..." : DATA_CONTENT.pages.contact.submitLabel}
        </button>
      </div>
    </form>
  );
}
