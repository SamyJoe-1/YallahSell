/**
 * The variety definition, and the combination algebra the SKU matrix is built
 * from.
 *
 * Pure functions, deliberately outside React: the canonical key produced here
 * must be byte-identical to the one the server derives, because the UNIQUE
 * index on (product, country, varietyKey, ownerKey) is what stops "Black" and
 * "black" becoming two SKUs for one physical combination. A rule that lives in
 * a component is a rule that gets re-implemented slightly differently the next
 * time someone needs it.
 */

export interface VarietyValueDraft {
  /** Machine value — lowercased, stable. This is what the key is built from. */
  v: string;
  label: string;
  /** Swatches only. A colour NAME cannot be turned into a colour by code. */
  hex?: string;
  image?: string;
}

export interface VarietyGroupDraft {
  key: string;
  label: string;
  type: "swatch" | "chip" | "image";
  values: VarietyValueDraft[];
}

/** Storage shape — what `products.varieties` holds. */
export function serializeVarieties(groups: VarietyGroupDraft[]): string | undefined {
  const clean = groups
    .map((g) => ({
      key: g.key.trim().toLowerCase(),
      type: g.type,
      label: { en: g.label.trim() || g.key.trim() },
      values: g.values
        .map((v) => ({
          v: v.v.trim().toLowerCase(),
          label: { en: v.label.trim() || v.v.trim() },
          ...(v.hex ? { hex: v.hex } : {}),
          ...(v.image ? { image: v.image } : {}),
        }))
        .filter((v) => v.v !== ""),
    }))
    .filter((g) => g.key !== "" && g.values.length > 0);

  return clean.length === 0 ? undefined : JSON.stringify(clean);
}

export function parseVarieties(raw?: string | null): VarietyGroupDraft[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const out: VarietyGroupDraft[] = [];
  for (const g of parsed) {
    if (typeof g !== "object" || g === null) continue;
    const rec = g as Record<string, unknown>;
    const key = typeof rec.key === "string" ? rec.key.toLowerCase() : "";
    if (!key) continue;
    const values = Array.isArray(rec.values) ? rec.values : [];
    out.push({
      key,
      label: text(rec.label) || key,
      type:
        rec.type === "swatch" || rec.type === "image" || rec.type === "chip"
          ? rec.type
          : "chip",
      values: values
        .map((v): VarietyValueDraft | null => {
          if (typeof v !== "object" || v === null) return null;
          const vr = v as Record<string, unknown>;
          const value = typeof vr.v === "string" ? vr.v.toLowerCase() : "";
          if (!value) return null;
          return {
            v: value,
            label: text(vr.label) || value,
            hex: typeof vr.hex === "string" ? vr.hex : undefined,
            image: typeof vr.image === "string" ? vr.image : undefined,
          };
        })
        .filter((v): v is VarietyValueDraft => v !== null),
    });
  }
  return out;
}

/** `{en: "Black"}` or `"Black"` → `"Black"`. */
function text(v: unknown): string {
  if (typeof v === "string") return v;
  if (typeof v === "object" && v !== null) {
    const rec = v as Record<string, unknown>;
    for (const k of ["en", "ar", "ru"]) {
      if (typeof rec[k] === "string") return rec[k];
    }
  }
  return "";
}

/**
 * Every buyable combination, as canonical keys.
 *
 * Key-sorted and lowercased — the same normalisation the server applies. The
 * cartesian product is bounded by the caller (see MAX_COMBINATIONS): 5 groups
 * of 10 values is 100,000 rows, which is a frozen tab and a rejected write, so
 * the form has to refuse before it renders rather than after.
 */
export function combinations(groups: VarietyGroupDraft[]): string[] {
  const usable = groups
    .filter((g) => g.key.trim() !== "" && g.values.length > 0)
    .sort((a, b) => a.key.localeCompare(b.key));
  if (usable.length === 0) return [""];

  let acc: string[] = [""];
  for (const g of usable) {
    const next: string[] = [];
    for (const prefix of acc) {
      for (const v of g.values) {
        const part = `${g.key.trim().toLowerCase()}:${v.v.trim().toLowerCase()}`;
        next.push(prefix ? `${prefix}|${part}` : part);
      }
    }
    acc = next;
  }
  return acc;
}

export const MAX_COMBINATIONS = 200;

/** `color:black|size:m` → "Black · M", using the declared labels. */
export function describeKey(key: string, groups: VarietyGroupDraft[]): string {
  if (!key) return "Standard";
  return key
    .split("|")
    .map((part) => {
      const i = part.indexOf(":");
      if (i <= 0) return part;
      const g = groups.find((x) => x.key.toLowerCase() === part.slice(0, i));
      const v = g?.values.find((x) => x.v === part.slice(i + 1));
      return v?.label ?? part.slice(i + 1);
    })
    .join(" · ");
}
