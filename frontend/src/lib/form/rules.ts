/**
 * The rule vocabulary every dashboard form validates with.
 *
 * WHY A RULE LIST AND NOT A HAND-WRITTEN `validate()` PER FORM
 * -----------------------------------------------------------
 * Every form in this app used to carry its own `validate()` returning
 * `Record<string, string>`, and the messages it produced were `"Required"`.
 * That is a message that names neither the field nor the reason, on a dialog
 * with fourteen inputs — the user is told something is wrong and left to find
 * it. Worse, each copy drifted: `countries` said "Two letters, e.g. MA",
 * `users` said "A valid email", `categories` said "Required".
 *
 * A rule is a pure `(value, ctx) => string | null`. It receives the field's
 * LABEL, so the message it writes always names the field it came from —
 * "Email field is required", never "Required". One definition per constraint
 * means fixing the wording fixes it everywhere.
 *
 * MIRRORING THE SERVER (doctrine §7)
 * These rules exist to explain, not to authorise. The server's DTO is the
 * authority and rejects anything these let through. What they buy is a user who
 * learns which field is wrong BEFORE paying for a round trip — and they must
 * mirror the DTO exactly, because a form that accepts what the API rejects
 * teaches the user nothing.
 */

export interface RuleContext {
  /** Human label of the field under test. Every message is built from it. */
  label: string;
  /** The whole form, for cross-field rules (confirm-password, date ranges). */
  values: Readonly<Record<string, unknown>>;
}

/** Returns an error message, or null when the value passes. */
export type Rule<T = unknown> = (value: T, ctx: RuleContext) => string | null;

/**
 * "Is there anything here at all?" — the one predicate `required` and every
 * conditional rule share, so they cannot disagree about what empty means.
 *
 * `0` and `false` are PRESENT. A quantity of zero and an unticked switch are
 * answers, and a `required` rule that rejects them would make "0" unenterable.
 */
export function isBlank(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  if (value instanceof Set || value instanceof Map) return value.size === 0;
  return false;
}

/**
 * Rules other than `required` SKIP an empty value.
 *
 * Without this, an optional phone number that the user left blank fails a
 * format rule, and the form demands a valid value for something it never
 * asked for. Emptiness is `required`'s business alone.
 */
function whenPresent<T>(check: Rule<T>): Rule<T> {
  return (value, ctx) => (isBlank(value) ? null : check(value, ctx));
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : String(v ?? ""));

/* ── Presence ─────────────────────────────────────────────────────────── */

/** "Email field is required." */
export function required(): Rule {
  return (value, { label }) =>
    isBlank(value) ? `${label} field is required` : null;
}

/**
 * Required only when the rest of the form says so.
 *
 * The case this exists for: a discount percentage that is mandatory once the
 * "discounted" switch is on and meaningless while it is off. Encoding that as
 * a rule keeps the condition next to the field it governs, rather than as an
 * `if` buried in a submit handler where the next person will not find it.
 */
export function requiredWhen(
  condition: (values: Readonly<Record<string, unknown>>) => boolean,
): Rule {
  return (value, { label, values }) =>
    condition(values) && isBlank(value)
      ? `${label} field is required`
      : null;
}

/** At least one item chosen — for checkbox groups, chips and multi-selects. */
export function requiredList(itemNoun = "item"): Rule {
  return (value, { label }) => {
    const size =
      value instanceof Set || value instanceof Map
        ? value.size
        : Array.isArray(value)
          ? value.length
          : 0;
    return size === 0 ? `${label} needs at least one ${itemNoun}` : null;
  };
}

/* ── Text shape ───────────────────────────────────────────────────────── */

export function minLength(n: number): Rule {
  return whenPresent((value, { label }) =>
    text(value).length < n
      ? `${label} must be at least ${n} characters`
      : null,
  );
}

export function maxLength(n: number): Rule {
  return whenPresent((value, { label }) =>
    text(value).length > n
      ? `${label} must be ${n} characters or fewer`
      : null,
  );
}

export function exactLength(n: number): Rule {
  return whenPresent((value, { label }) =>
    text(value).length !== n
      ? `${label} must be exactly ${n} characters`
      : null,
  );
}

/**
 * A shape check with a HUMAN description of the shape.
 *
 * `describe` is not optional on purpose. A regex the user cannot read is not
 * an explanation, and "invalid format" is the same dead end as "Required" —
 * so the call site is forced to say what good looks like.
 */
export function pattern(re: RegExp, describe: string): Rule {
  return whenPresent((value, { label }) =>
    re.test(text(value)) ? null : `${label} must be ${describe}`,
  );
}

/**
 * Deliberately loose. The authority on "is this address real" is the
 * verification email, not a regex — this only catches the typo where the @ or
 * the dot is missing, which is what the user can actually act on.
 */
export function email(): Rule {
  return whenPresent((value, { label }) =>
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text(value))
      ? null
      : `${label} must be a valid email address`,
  );
}

export function url(): Rule {
  return whenPresent((value, { label }) => {
    try {
      const parsed = new URL(text(value));
      return parsed.protocol === "http:" || parsed.protocol === "https:"
        ? null
        : `${label} must start with http:// or https://`;
    } catch {
      return `${label} must be a valid URL`;
    }
  });
}

export function slug(): Rule {
  return pattern(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "lowercase letters, numbers and single hyphens",
  );
}

/* ── Numbers & money ──────────────────────────────────────────────────── */

/**
 * A decimal held as a STRING, with a bounded scale.
 *
 * Money and exchange rates travel as strings from the input to the DECIMAL
 * column and are never parsed to a float on the way — `0.1 + 0.2` is the
 * reason. This validates the text the user typed against the column's scale,
 * so a rate with seven decimals is refused here rather than silently rounded
 * by the driver.
 */
export function decimal(places = 2): Rule {
  return whenPresent((value, { label }) =>
    new RegExp(`^\\d+(\\.\\d{1,${places}})?$`).test(text(value))
      ? null
      : `${label} must be a positive number with up to ${places} decimal place${places === 1 ? "" : "s"}`,
  );
}

export function integer(): Rule {
  return whenPresent((value, { label }) =>
    Number.isInteger(Number(text(value)))
      ? null
      : `${label} must be a whole number`,
  );
}

export function min(n: number): Rule {
  return whenPresent((value, { label }) => {
    const num = Number(text(value));
    if (Number.isNaN(num)) return `${label} must be a number`;
    return num < n ? `${label} must be ${n} or more` : null;
  });
}

export function max(n: number): Rule {
  return whenPresent((value, { label }) => {
    const num = Number(text(value));
    if (Number.isNaN(num)) return `${label} must be a number`;
    return num > n ? `${label} must be ${n} or less` : null;
  });
}

/* ── Cross-field ──────────────────────────────────────────────────────── */

/** Confirm-password and the like. `otherLabel` keeps the message readable. */
export function matches(otherKey: string, otherLabel: string): Rule {
  return (value, { label, values }) =>
    value === values[otherKey]
      ? null
      : `${label} must match ${otherLabel}`;
}

/**
 * Ordering between two fields — date ranges, min/max days, price floors.
 *
 * Reported on the LATER field: that is the one the user most recently touched
 * and the one they can fix without re-reading the whole form.
 */
export function notBefore(otherKey: string, otherLabel: string): Rule {
  return whenPresent((value, { label, values }) => {
    const other = values[otherKey];
    if (isBlank(other)) return null;
    return String(value) < String(other)
      ? `${label} cannot be earlier than ${otherLabel}`
      : null;
  });
}

export function notLessThan(otherKey: string, otherLabel: string): Rule {
  return whenPresent((value, { label, values }) => {
    const other = values[otherKey];
    if (isBlank(other)) return null;
    return Number(value) < Number(other)
      ? `${label} cannot be less than ${otherLabel}`
      : null;
  });
}

export function differentFrom(otherKey: string, otherLabel: string): Rule {
  return whenPresent((value, { label, values }) =>
    isBlank(values[otherKey]) || String(value) !== String(values[otherKey])
      ? null
      : `${label} must be different from ${otherLabel}`,
  );
}

/* ── Escape hatch ─────────────────────────────────────────────────────── */

/**
 * A one-off constraint, still expressed as a rule.
 *
 * It exists so a form with a genuinely unique requirement does not go back to
 * writing its own `validate()` — the odd case joins the pipeline instead of
 * bypassing it. Return the finished message (naming the field) or null.
 */
export function custom<T = unknown>(check: Rule<T>): Rule<T> {
  return check;
}
