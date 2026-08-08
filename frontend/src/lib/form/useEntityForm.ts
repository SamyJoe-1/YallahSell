"use client";

import * as React from "react";
import { GraphQLError } from "../graphql";
import { notify } from "../notify";
import { friendlyMessage } from "../useResource";
import { reportClientError } from "../api/report";
import type { Rule, RuleContext } from "./rules";

/**
 * The ONE way a dashboard form validates, submits and reports.
 *
 * This is the hook `components/form/Field.tsx` has referred to since it was
 * written and which never existed — so every form grew its own `validate()`,
 * its own `Record<string, string>` of field errors, and its own red `<p>` at
 * the bottom of the dialog. Twenty-five copies, twenty-five wordings, and
 * `"Required"` as the message on most of them.
 *
 * WHAT A FORM GETS BY USING IT
 *  - Messages that name the field and the reason ("Email field is required").
 *  - The FIRST error raised as a corner toast, the rest held in state.
 *  - Every failing control outlined in red at once, so a form with four
 *    problems is fixed in one pass rather than four submit-and-discover cycles.
 *  - Focus and scroll moved to the first offending control — on a long product
 *    page the invalid field is frequently off-screen, and an error about a
 *    field you cannot see is not feedback.
 *  - Server rejections mapped back onto the field that caused them, so
 *    "already registered" lands on `email` instead of in a banner.
 *
 * WHAT IT DELIBERATELY DOES NOT DO
 *  - It does not validate on every keystroke. Telling someone their email is
 *    invalid while they are still on the third character is noise. It validates
 *    on submit; touching a field only CLEARS its error, so the red outline goes
 *    away as the problem is fixed.
 *  - It does not own the request. The caller passes `onSubmit`; this hook owns
 *    the busy flag, the error routing and the reporting around it.
 */

export interface FieldSpec {
  /** Human label. Every message this field produces is built from it. */
  label: string;
  rules: Rule[];
}

export type FormSchema<V> = Partial<Record<keyof V & string, FieldSpec>>;

/**
 * Maps a server rejection onto the field that caused it.
 *
 * The API's conflicts arrive as prose — `"user@x.com is already registered."`,
 * `"Country code MA is already used."` — with no machine-readable field. Rather
 * than have the backend grow a field-name contract for the sake of the UI,
 * each form declares the handful of patterns it can be rejected for. The
 * server's own message is what gets shown; only the FIELD is inferred.
 */
export interface ServerFieldRule<V> {
  match: RegExp;
  field: keyof V & string;
  /** Override the server's wording when it is not user-ready. */
  message?: string;
}

export interface EntityFormOptions<V extends Record<string, unknown>> {
  initial: V;
  schema: FormSchema<V>;
  onSubmit: (values: V) => Promise<void>;
  /** Toast raised after a successful submit. Omit for silent saves. */
  successMessage?: string;
  serverFields?: ServerFieldRule<V>[];
  /** Section name for the classified client error log. */
  source?: string;
}

export interface FieldBinding {
  label: string;
  required: boolean;
  /** Message for assistive tech; rendered sr-only, never as visible text. */
  error?: string;
  /** Drives the red outline. */
  invalid: boolean;
  /** Anchors focus/scroll on failure. Rendered as `data-field`. */
  name: string;
}

export interface EntityForm<V extends Record<string, unknown>> {
  values: V;
  setValue: <K extends keyof V>(key: K, value: V[K]) => void;
  patch: (values: Partial<V>) => void;
  /** Re-seed the whole form — used when a dialog opens on a different row. */
  reset: (next?: V) => void;
  errors: Partial<Record<keyof V & string, string>>;
  /** Schema-ordered, so "the first error" is stable and top-to-bottom. */
  errorList: Array<{ field: string; message: string }>;
  /** Spread onto any field component: `<TextField {...form.field("email")} />` */
  field: (key: keyof V & string) => FieldBinding;
  /** Validate + submit. Resolves true only when the save went through. */
  submit: () => Promise<boolean>;
  /** Validate without submitting — for wizards gating a "Next" button. */
  validate: () => boolean;
  clearErrors: () => void;
  /** Raise an error against one field by hand, e.g. from a nested editor. */
  setFieldError: (key: keyof V & string, message: string | null) => void;
  busy: boolean;
}

/* ── Core engine ──────────────────────────────────────────────────────────
 *
 * `useEntityForm` owns state for the ordinary case: a form whose values are
 * just fields. Some forms are not that — the product wizard has steps, a
 * restorable disk draft and nested editors, and owns a state machine that
 * predates this hook.
 *
 * Those forms use the two functions below DIRECTLY. Same rules, same wording,
 * same toast, same red outline, same focus behaviour — the hook is only the
 * ergonomic wrapper around them. This is what stops "a complicated form" from
 * becoming the excuse for a fourteenth hand-rolled `validate()`.
 */

export interface FormFailure {
  field: string;
  message: string;
}

/**
 * Run a schema over a values object and collect EVERY failure, in schema order.
 *
 * All of them, not just the first: the user gets one red outline per broken
 * field in a single pass, rather than fixing one and discovering the next.
 */
export function validateValues<V extends Record<string, unknown>>(
  schema: FormSchema<V>,
  values: V,
): FormFailure[] {
  const found: FormFailure[] = [];
  for (const [key, spec] of Object.entries(schema) as Array<
    [string, FieldSpec | undefined]
  >) {
    if (!spec) continue;
    const ctx: RuleContext = { label: spec.label, values };
    for (const rule of spec.rules) {
      const message = rule(values[key], ctx);
      if (message) {
        // One message per field. A blank email is "required", not "required
        // AND not a valid address" — the second is noise.
        found.push({ field: key, message });
        break;
      }
    }
  }
  return found;
}

/**
 * Announce a set of failures: first one to a toast, focus to the control.
 *
 * `onBeforeFocus` exists for the wizard — the offending field may be on a step
 * that is not rendered, and focusing it has to wait until that step is shown.
 */
export function reportValidation(
  found: FormFailure[],
  options: { onBeforeFocus?: (failures: FormFailure[]) => void } = {},
): boolean {
  if (found.length === 0) return true;

  // The first problem, top to bottom, is the one worth saying out loud. The
  // count tells the user there is more waiting without listing all of it.
  notify.error(found[0].message, {
    title:
      found.length > 1
        ? `${found.length} fields need attention`
        : "Check this field",
  });

  options.onBeforeFocus?.(found);
  // Deferred a frame: a caller that just switched wizard step has not rendered
  // the target yet, and focusing a field that does not exist is a no-op the
  // user experiences as "it told me but didn't take me there".
  requestAnimationFrame(() => focusField(found[0].field));
  return false;
}

/** Failures as the `Record` shape field components read their error from. */
export function failuresToErrors(found: FormFailure[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const f of found) map[f.field] = f.message;
  return map;
}

/** Focus and reveal the control that failed. */
function focusField(name: string): void {
  const key = CSS.escape(name);
  const host =
    document.querySelector<HTMLElement>(`[data-field="${key}"]`) ??
    // Composite fields render ONE control for SEVERAL schema keys — a
    // localized triple (nameEn/nameAr/nameRu) is one input behind three tabs.
    // They claim every key they cover in a space-separated `data-field-group`,
    // so a failure on the Arabic locale still scrolls to the right control.
    document.querySelector<HTMLElement>(`[data-field-group~="${key}"]`);
  if (!host) return;
  // The wrapper is a layout element; the thing worth focusing is the control
  // inside it. Falling back to the wrapper keeps composite fields (media
  // pickers, chip groups) scroll-into-view even when they hold no input.
  const control = host.querySelector<HTMLElement>(
    "input:not([type=hidden]), textarea, select, [contenteditable=true], button",
  );
  const target = control ?? host;
  target.scrollIntoView({ block: "center", behavior: "smooth" });
  // `preventScroll` because scrollIntoView above is already doing it, smoothly;
  // letting focus() scroll as well produces a visible double-jump.
  target.focus({ preventScroll: true });
}

export function useEntityForm<V extends Record<string, unknown>>(
  options: EntityFormOptions<V>,
): EntityForm<V> {
  const { initial, schema, onSubmit, successMessage, serverFields, source } =
    options;

  const [values, setValues] = React.useState<V>(initial);
  const [errors, setErrors] = React.useState<
    Partial<Record<keyof V & string, string>>
  >({});
  const [busy, setBusy] = React.useState(false);

  // The caller re-creates `schema`, `onSubmit` and `serverFields` on every
  // render (they are object/arrow literals at the call site). Holding them in
  // refs keeps `submit` stable without forcing every form to wrap its handler
  // in useCallback — the kind of ceremony that gets skipped, and then the
  // stale-closure bug is someone's afternoon.
  const latest = React.useRef({ schema, onSubmit, serverFields, values });
  latest.current = { schema, onSubmit, serverFields, values };

  const setValue = React.useCallback(
    <K extends keyof V>(key: K, value: V[K]): void => {
      setValues((v) => ({ ...v, [key]: value }));
      // Clearing on edit, not re-validating: the outline disappears the moment
      // the user acts on it, without accusing them of a new mistake mid-word.
      setErrors((e) => {
        if (!(key in e)) return e;
        const next = { ...e };
        delete next[key as keyof V & string];
        return next;
      });
    },
    [],
  );

  const patch = React.useCallback((next: Partial<V>): void => {
    setValues((v) => ({ ...v, ...next }));
    setErrors((e) => {
      const keys = Object.keys(next);
      if (!keys.some((k) => k in e)) return e;
      const cleared = { ...e };
      for (const k of keys) delete cleared[k as keyof V & string];
      return cleared;
    });
  }, []);

  const reset = React.useCallback(
    (next?: V): void => {
      setValues(next ?? initial);
      setErrors({});
      setBusy(false);
    },
    // `initial` is a literal at most call sites; depending on it would reset
    // the form on every parent render. The ref-free choice here is deliberate:
    // `reset()` with no argument means "back to the values this form was
    // MOUNTED with", which is what a Cancel button means.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const clearErrors = React.useCallback(() => setErrors({}), []);

  const setFieldError = React.useCallback(
    (key: keyof V & string, message: string | null): void => {
      setErrors((e) => {
        const next = { ...e };
        if (message) next[key] = message;
        else delete next[key];
        return next;
      });
    },
    [],
  );

  const collect = React.useCallback(
    (): FormFailure[] =>
      validateValues(latest.current.schema, latest.current.values),
    [],
  );

  const applyFailures = React.useCallback((found: FormFailure[]): boolean => {
    setErrors(
      failuresToErrors(found) as Partial<Record<keyof V & string, string>>,
    );
    return reportValidation(found);
  }, []);

  const validate = React.useCallback(
    (): boolean => applyFailures(collect()),
    [applyFailures, collect],
  );

  const submit = React.useCallback(async (): Promise<boolean> => {
    // A double-click on Save must not fire two mutations. The guard is here
    // rather than only on the button's `disabled`, because a form can also be
    // submitted by Enter while the button is mid-render.
    if (busy) return false;
    if (!applyFailures(collect())) return false;

    setBusy(true);
    try {
      await latest.current.onSubmit(latest.current.values);
      if (successMessage) notify.success(successMessage);
      return true;
    } catch (e) {
      const rule = e instanceof GraphQLError
        ? latest.current.serverFields?.find((r) => r.match.test(e.message))
        : undefined;

      const { message, reference } = friendlyMessage(e);

      if (rule) {
        // The server found a problem the client could not know about — a
        // uniqueness clash. Treated exactly like a local failure so the user
        // sees the same red outline in the same place.
        const shown = rule.message ?? message;
        setErrors({ [rule.field]: shown } as Partial<
          Record<keyof V & string, string>
        >);
        notify.error(shown, { title: "Check this field" });
        focusField(rule.field);
      } else {
        notify.error(message, { reference: reference ?? undefined });
      }

      reportClientError({
        code: "FORM_SUBMIT_FAILED",
        message: e instanceof Error ? e.message : String(e),
        source,
        traceId: reference ?? undefined,
        level: "warn",
      });
      return false;
    } finally {
      setBusy(false);
    }
  }, [applyFailures, busy, collect, source, successMessage]);

  /**
   * `required` is DERIVED, not declared twice.
   *
   * Running the rules against an empty value answers "would blank be rejected
   * right now?" — which is precisely what the asterisk claims. It also makes
   * `requiredWhen` honest for free: the marker appears and disappears as the
   * condition that governs it changes, instead of being a static prop someone
   * has to remember to keep in sync.
   */
  const field = React.useCallback(
    (key: keyof V & string): FieldBinding => {
      const spec = schema[key];
      if (!spec) {
        // A typo'd key would otherwise render an unlabelled control that no
        // rule can ever fail — silently unvalidated. Loud is better.
        throw new Error(`useEntityForm: no schema entry for field "${key}"`);
      }
      const ctx: RuleContext = { label: spec.label, values };
      return {
        label: spec.label,
        required: spec.rules.some((rule) => rule(undefined, ctx) !== null),
        error: errors[key],
        invalid: Boolean(errors[key]),
        name: key,
      };
    },
    [errors, schema, values],
  );

  const errorList = React.useMemo(
    () =>
      (Object.keys(schema) as Array<keyof V & string>)
        .filter((k) => errors[k])
        .map((k) => ({ field: k, message: errors[k] as string })),
    [errors, schema],
  );

  return {
    values,
    setValue,
    patch,
    reset,
    errors,
    errorList,
    field,
    submit,
    validate,
    clearErrors,
    setFieldError,
    busy,
  };
}
