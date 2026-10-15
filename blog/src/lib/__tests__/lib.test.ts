import { test } from "node:test";
import assert from "node:assert/strict";
import { pickWeighted, splitAtSlots, AD_SLOTS } from "../ads.ts";
import { localePath, postPath, categoryPath, isCursor } from "../i18n.ts";

test("pickWeighted respects weights and handles empties", () => {
  const items = [
    { id: "a", weight: 1 },
    { id: "b", weight: 3 },
  ];
  assert.equal(pickWeighted(items, 0.0)?.id, "a");
  assert.equal(pickWeighted(items, 0.24)?.id, "a");
  assert.equal(pickWeighted(items, 0.26)?.id, "b");
  assert.equal(pickWeighted(items, 0.999)?.id, "b");
  assert.equal(pickWeighted([], 0.5), null);
  assert.equal(pickWeighted([{ weight: 0 }], 0.5), null);
});

test("splitAtSlots cuts article HTML at the backend's anchors only", () => {
  const html = `<p>a</p><div data-ys-slot="post_incontent_1"></div><p>b</p><div data-ys-slot="bogus"></div><p>c</p>`;
  assert.deepEqual(splitAtSlots(html), [
    { html: "<p>a</p>" },
    { slot: "post_incontent_1" },
    { html: "<p>b</p>" },
    { html: "<p>c</p>" },
  ]);
  assert.deepEqual(splitAtSlots("<p>x</p>"), [{ html: "<p>x</p>" }]);
});

test("every slot reserves a size on at least one breakpoint", () => {
  for (const [k, s] of Object.entries(AD_SLOTS)) {
    assert.ok(s.desktop || s.mobile, k);
  }
});

test("locale paths: English unprefixed, Arabic under /ar, slugs encoded", () => {
  assert.equal(localePath("en", "/"), "/");
  assert.equal(localePath("ar", "/"), "/ar");
  assert.equal(postPath("ar", "دليل"), "/ar/%D8%AF%D9%84%D9%8A%D9%84");
  assert.equal(categoryPath("en", "cod"), "/category/cod");
});

test("isCursor accepts backend cursors and rejects junk", () => {
  const good = Buffer.from("1760000000000:42").toString("base64url");
  assert.equal(isCursor(good), true);
  assert.equal(isCursor("xyz"), false);
  assert.equal(isCursor(Buffer.from("drop table").toString("base64url")), false);
});
