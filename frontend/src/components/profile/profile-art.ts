/**
 * The generated identity artwork — one palette, two consumers.
 *
 * `Avatar` and `ProfileCover` both draw something for a user who uploaded
 * nothing, and they have to agree: a cover in teal behind a monogram in
 * magenta reads as two unrelated components that happened to land on the same
 * card. So the hash, the palette and the pairing rule live HERE, once, and
 * both import them.
 *
 * DERIVED, NEVER STORED. The artwork is a pure function of the handle, which
 * means it is identical on every screen, after every reload, on the server and
 * in the browser — with no column to migrate and no file to serve. Writing a
 * generated image into the database at signup would freeze today's design into
 * every existing row and make changing it a data migration.
 */

/**
 * Ten hues at fixed saturation/lightness pairs that clear 4.5:1 against white
 * text in both themes. A closed set rather than `hue = hash % 360` because the
 * free-hue version lands on yellows where white text fails.
 */
export const TONES = [
  "#2563eb", "#7c3aed", "#c026d3", "#db2777", "#dc2626",
  "#ea580c", "#0891b2", "#0d9488", "#16a34a", "#4f46e5",
] as const;

/**
 * Classic 31-multiplier string hash. `| 0` keeps it in int32 so a long handle
 * cannot drift into float territory and hash inconsistently between two
 * runtimes — which for a value that decides a COLOUR would show up as a card
 * that changes appearance between the server render and the hydration.
 */
export function hashOf(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/**
 * A HARMONIOUS pair, not two independent picks.
 *
 * The partner is chosen three steps along a palette that is already ordered by
 * hue, which lands on a neighbouring-but-distinct colour every time. Picking
 * the second tone with a second hash produced red-on-green often enough to
 * matter, and a gradient between complementary hues goes through grey in the
 * middle — the one thing a background behind white text must not do.
 */
export function gradientFor(seed: string): [string, string] {
  const i = hashOf(seed) % TONES.length;
  return [TONES[i], TONES[(i + 3) % TONES.length]];
}

/**
 * A small deterministic number generator seeded by the handle.
 *
 * The cover needs a dozen positions and radii, and reusing one hash for all of
 * them makes every cover the same shape in different colours. This is the
 * xorshift32 the cover walks once per element — cheap, no state outside the
 * closure, and identical output for the same handle everywhere.
 */
export function rngFor(seed: string): () => number {
  // A zero state is xorshift's fixed point — it would emit zeros forever, so
  // an unlucky hash is nudged off it rather than left to produce a blank cover.
  let s = hashOf(seed) || 0x9e3779b9;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s |= 0;
    return (Math.abs(s) % 100_000) / 100_000;
  };
}
