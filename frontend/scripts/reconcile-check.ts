/**
 * reconcileSkus — which SKU rows exist after an edit. Run:
 *   npx tsx scripts/reconcile-check.ts
 *
 * The rule under test: OWNERS KEEP EXACTLY THE ROWS THEY HAVE. One merchant may
 * hold Black only, another Black + Blue, another White; an ordinary edit never
 * puts a deleted row back; only a NEW combination (a value just added with its
 * ✓) is created, for every owner.
 */
import assert from "node:assert/strict";
import { reconcileSkus, ownerCodeFor } from "../src/components/product/OfferEditor";
import { combinations, type VarietyGroupDraft } from "../src/lib/product-varieties";
import type { ProductOfferForm, ProductSkuForm } from "../src/lib/api/products";

let pass = 0;
const test = (name: string, fn: () => void): void => {
  fn();
  pass++;
  console.log(`  ✓ ${name}`);
};

const group = (...vals: Array<[string, boolean?]>): VarietyGroupDraft[] => [
  {
    key: "color",
    label: "Color",
    type: "chip",
    values: vals.map(([v, applied]) => ({ v, label: v, applied: applied ?? true, sku: `X-${v.toUpperCase()}` })),
  },
];
const row = (key: string, saleType: "dropshipping" | "wholesale", merchantId?: string, stock = 5): ProductSkuForm => ({
  id: `${saleType}-${merchantId ?? 0}-${key}`,
  varietyKey: key,
  code: `C-${key}`,
  stock,
  virtualStock: stock,
  active: true,
  saleType,
  merchantId,
});
const offer = (skus: ProductSkuForm[]): ProductOfferForm =>
  ({ countryId: 1, shipsFromCountryId: 1, active: true, sortOrder: 0, baseSku: "BASE", baseStock: 9, defaultTraderPrice: "10", skus }) as ProductOfferForm;
const view = (o: ProductSkuForm[]): string[] =>
  o.map((s) => `${s.saleType === "dropshipping" ? "DS" : "M" + s.merchantId}:${s.varietyKey.replace("color:", "") || "-"}`).sort();

console.log("reconcileSkus");

// Merchant A: black only. Merchant B: black + blue. Merchant C: white only. Platform: black + blue + white.
const base = offer([
  row("color:black", "dropshipping"), row("color:blue", "dropshipping"), row("color:white", "dropshipping"),
  row("color:black", "wholesale", "A"),
  row("color:black", "wholesale", "B"), row("color:blue", "wholesale", "B"),
  row("color:white", "wholesale", "C"),
]);
const g3 = group(["black"], ["blue"], ["white"]);
const k3 = combinations(g3);

test("a variant's own price survives an unrelated edit", () => {
  const priced = offer([
    { ...row("color:black", "dropshipping"), traderPrice: "10.00" },
    { ...row("color:blue", "dropshipping"), traderPrice: "25.50" },
  ]);
  const g = group(["black"], ["blue"]);
  const out = reconcileSkus(priced, combinations(g), true, g, "T", { newKeys: [] });
  assert.deepEqual(out.map((s) => s.traderPrice), ["10.00", "25.50"]);
});

test("editing the market price (resetPrices) restamps every variant", () => {
  const priced = offer([
    { ...row("color:black", "dropshipping"), traderPrice: "10.00" },
    { ...row("color:blue", "dropshipping"), traderPrice: "25.50" },
  ]);
  const g = group(["black"], ["blue"]);
  const out = reconcileSkus({ ...priced, defaultTraderPrice: "12.00" }, combinations(g), true, g, "T", { newKeys: [], resetPrices: true });
  assert.deepEqual(out.map((s) => s.traderPrice), ["12.00", "12.00"]);
});

test("a brand-new variant starts at the market price", () => {
  const priced = offer([{ ...row("color:black", "dropshipping"), traderPrice: "10.00" }]);
  const g = group(["black"], ["blue"]);
  const out = reconcileSkus(priced, combinations(g), true, g, "T", { newKeys: ["color:blue"] });
  assert.equal(out.find((s) => s.varietyKey === "color:blue")?.traderPrice, "10");
});

test("an ordinary edit keeps every owner's own set — nobody gets forced rows", () => {
  const out = reconcileSkus(base, k3, true, g3, "T", { newKeys: [] });
  assert.deepEqual(view(out), view(base.skus));
});

test("a row the owner deleted stays deleted through later edits", () => {
  const without = offer(base.skus.filter((s) => !(s.merchantId === "B" && s.varietyKey === "color:blue")));
  const out = reconcileSkus(without, k3, true, g3, "T", { newKeys: [] });
  assert.ok(!view(out).includes("MB:blue"));
  assert.ok(view(out).includes("MB:black"));
});

test("a NEW value creates its row for every owner, and only that value", () => {
  const g4 = group(["black"], ["blue"], ["white"], ["gold"]);
  const out = reconcileSkus(base, combinations(g4), true, g4, "T", { newKeys: ["color:gold"] });
  const added = view(out).filter((v) => v.endsWith(":gold"));
  assert.deepEqual(added, ["DS:gold", "MA:gold", "MB:gold", "MC:gold"]);
  assert.equal(out.length, base.skus.length + 4);
  // …and no owner who skipped a value suddenly gets it
  assert.ok(!view(out).includes("MA:blue") && !view(out).includes("MC:black"));
});

test("a NEW value starts at 0 units on the edit page and carries the value's default SKU", () => {
  const g4 = group(["black"], ["blue"], ["white"], ["gold"]);
  const out = reconcileSkus(base, combinations(g4), true, g4, "T", { newKeys: ["color:gold"], startAtZero: true });
  const gold = out.filter((s) => s.varietyKey === "color:gold");
  assert.ok(gold.every((s) => s.stock === 0));
  assert.ok(gold.filter((s) => s.saleType === "dropshipping").every((s) => s.code === "X-GOLD"));
});

test("removing a value drops that combination for every owner and leaves the rest", () => {
  const g2 = group(["black"], ["white"]);
  const out = reconcileSkus(base, combinations(g2), true, g2, "T", { newKeys: [] });
  assert.ok(view(out).every((v) => !v.endsWith(":blue")));
  assert.equal(out.length, base.skus.length - 2); // DS:blue + MB:blue
});

test("a draft value (no ✓) makes no rows at all", () => {
  const gd = group(["black"], ["blue"], ["white"], ["gold", false]);
  assert.deepEqual(combinations(gd), k3);
  const out = reconcileSkus(base, combinations(gd), true, gd, "T", { newKeys: [] });
  assert.equal(out.length, base.skus.length);
});

test("drop-shipping switched ON rebuilds the platform rows but not the merchants'", () => {
  const msOnly = offer(base.skus.filter((s) => s.saleType === "wholesale"));
  const out = reconcileSkus(msOnly, k3, true, g3, "T", { newKeys: [], forceDropshipping: true });
  assert.equal(out.filter((s) => s.saleType === "dropshipping").length, 3);
  assert.equal(out.filter((s) => s.saleType === "wholesale").length, msOnly.skus.length);
});

test("a new market (every combination is new) gets all its platform rows", () => {
  const fresh = offer([]);
  const out = reconcileSkus(fresh, k3, true, g3, "T", { newKeys: "all" });
  assert.equal(out.length, 3);
});

test("a market whose platform rows were all deleted stays empty (no ghost rows) on a price edit", () => {
  const noDs = offer(base.skus.filter((s) => s.saleType === "wholesale"));
  const out = reconcileSkus(noDs, k3, true, g3, "T", { newKeys: [] });
  assert.equal(out.filter((s) => s.saleType === "dropshipping").length, 0);
});

test("flat product (no variants) is unchanged: one row per owner, stock from the form", () => {
  const flat = offer([row("", "dropshipping", undefined, 3), row("", "wholesale", "A", 4)]);
  const out = reconcileSkus({ ...flat, baseStock: 11 }, [""], true, [], "T", { newKeys: [] });
  assert.equal(out.length, 2);
  assert.equal(out.find((s) => s.saleType === "dropshipping")!.stock, 11);
  assert.equal(out.find((s) => s.saleType === "wholesale")!.stock, 4);
});

test("a seller's own units pass through untouched", () => {
  const mine = { ...row("color:black", "wholesale", "Z"), ownerSellerId: "Z" };
  const out = reconcileSkus(offer([mine]), k3, true, g3, "T", { newKeys: [] });
  assert.equal(out.length, 1);
  assert.equal(out[0].stock, mine.stock);
});

console.log("ownerCodeFor");

test("a merchant added later starts on the platform's code for that variant (shared physical SKU)", () => {
  assert.equal(ownerCodeFor(base, "color:blue", g3, "T"), "C-color:blue");
});

test("…else the value's default SKU, else a generated code — never blank", () => {
  const noDs = offer(base.skus.filter((s) => s.saleType === "wholesale"));
  assert.equal(ownerCodeFor(noDs, "color:blue", g3, "T"), "X-BLUE");
  const bare: VarietyGroupDraft[] = [{ key: "color", label: "Color", type: "chip", values: [{ v: "blue", label: "Blue", applied: true }] }];
  assert.ok(ownerCodeFor(noDs, "color:blue", bare, "T").length > 0);
});

console.log(`\n${pass} passed`);
