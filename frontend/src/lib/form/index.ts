/**
 * The form layer, in one import.
 *
 *   import { useEntityForm, required, email, maxLength } from "@/lib/form";
 *
 * Every dashboard form validates through this. If a form needs a constraint
 * that is not here, the constraint belongs in `rules.ts` — not in a private
 * `validate()` inside that form, which is the pattern this replaced.
 */
export * from "./rules";
export * from "./useEntityForm";
export * from "./draft";
