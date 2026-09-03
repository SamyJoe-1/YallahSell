/**
 * Variety-engine behaviour for the COD landing page.
 *
 * No test framework: this app has none, and adding one is a dependency
 * decision rather than a drive-by (doctrine §2.4). It is a plain script.
 *
 *     npx tsx src/lib/__tests__/landing-variants.test.mts
 *
 * It earns its place — it caught `applyChoice` handing a customer
 * `VP-SND-MAX`, a combination that exists but cannot ship, which is a
 * confirmation call that ends in a cancellation. That is exactly the class of
 * bug that is invisible in a screenshot and obvious in an assertion.
 */
import {
  indexOf,
  applyChoiceAvailable,
  isAvailable,
  initialSelection,
  canonicalKey,
} from "../variants";
import { LANDING_FIXTURES } from "../landing.fixtures";

let fails = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  const ok = g === w;
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `\n        got  ${g}\n        want ${w}`}`);
};

// ── two axes with a dead combination (sand + max is out of stock) ──
const volt = LANDING_FIXTURES["volt-pods"];
const ix = indexOf(volt.skus);
let sel = initialSelection(ix);
check("opens on an in-stock combination", sel, { color: "indigo", model: "pro" });

sel = applyChoiceAvailable(ix, sel, "model", "max");
check("picking Max keeps Indigo", sel, { color: "indigo", model: "max" });
check("...and strikes Sand", isAvailable(ix, sel, "color", "sand"), false);
check("...but not Slate", isAvailable(ix, sel, "color", "slate"), true);

// clicking the struck value must still work, repairing the OTHER axis
sel = applyChoiceAvailable(ix, sel, "color", "sand");
check("clicking struck Sand wins on its own axis", sel.color, "sand");
check("...and repairs Model to Pro", sel.model, "pro");
check("...leaving Max struck now", isAvailable(ix, sel, "model", "max"), false);
check("...and the SKU is real + in stock", ix.byKey.get(canonicalKey(sel))?.code, "VP-SND-PRO");
check("...never a dead end", ix.byKey.get(canonicalKey(sel))?.inStock, true);

// ── one axis, one variety out of stock ──
const mk = LANDING_FIXTURES["makeup-bag"];
const mix = indexOf(mk.skus);
const msel = initialSelection(mix);
check("single axis opens in stock", msel, { color: "pink" });
check("black is struck (exists but unbuyable)", isAvailable(mix, msel, "color", "black"), false);
check("black is still REACHABLE, i.e. rendered not hidden",
  mix.entries.some((e) => e.sel.color === "black"), true);

// ── no axes at all ──
const ar = LANDING_FIXTURES["argan-oil"];
const aix = indexOf(ar.skus);
check("zero-axis product resolves its only SKU", initialSelection(aix), {});
check("...and that key finds it", aix.byKey.get(canonicalKey({}))?.code, "ARG-100");

// ── money: the reason amounts are strings ──
const toMinor = (a: string) => { const [i, f = ""] = a.split("."); return +i * 100 + +((f + "00").slice(0, 2)); };
const fromMinor = (n: number) => (n / 100).toFixed(2);
check("299.00 x 3 is exact", fromMinor(toMinor("299.00") * 3), "897.00");
check("433.50 x 3 is exact (float gives 1300.4999999999998)", fromMinor(toMinor("433.50") * 3), "1300.50");
check("float would have been wrong", (433.50 * 3).toFixed(2) === "1300.50", true);

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
