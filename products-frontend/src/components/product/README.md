# Product detail — versioned

`/product/[slug]` renders **one** of these. The route picks (see
`app/product/[slug]/page.tsx`):

| Folder | When it renders | What it is |
|---|---|---|
| `v2/` | **Default — every visitor, every crawler** | The deal-sheet layout. Live. |
| `v1/` | Only on `?version=1` | The original card-stack. Legacy fallback only. |

```
/product/waterproof-shoe-cover              → v2
/product/waterproof-shoe-cover?version=1    → v1
```

The canonical URL emitted by `generateMetadata` is always the clean
`/product/[slug]`, so the legacy query can never produce a duplicate URL in
search. `fetchProduct` is cached under the `catalog:product` tag regardless of
the query string — both layouts share one upstream call.

`ProductCard.tsx` sits outside both on purpose: it belongs to the listing and
home rails, not to the detail page, and is shared.

## Why the two are duplicated rather than sharing primitives

Each folder carries its own `Collapse`, `Tooltip`, `InfoTip`, `ImageLightbox`
and `ProductGallery`. That was deliberate while both were live candidates
under review; now that v2 has won, `v1` stays purely for old `?version=1`
links and gets no further feature work — it does not need `showPrice` parity
work, contact-us copy updates, or anything else beyond staying functional.

**v1 can be deleted** (and its primitives, since nothing else references them)
whenever the owner decides old `?version=1` links no longer need to resolve.

## What v2 changed, and why

Ranked by how strongly each element read as "the same page as a competitor's":

1. **The solid-blue big-number card → a paired result.** A full-width dark-blue
   rectangle with a white centred figure was the most recognisable shape on both
   pages. v2 keeps the arithmetic (`+` medallion, brand gradient) but the RESULT
   is two side-by-side panels — floor price on the gradient, recommended selling
   price beside it as its equal — inline-start aligned, never centred, so the
   two figures a seller actually compares sit next to each other.
2. **Pill segmented toggle → sheet tabs.** The mode switch is welded to the top
   edge of the sheet, so it also stops costing a row of its own.
3. **Card stack → one hairline-ruled sheet.** Every block used to be a separate
   rounded grey panel with its own border, padding and gap. They are now rows in
   one framed sheet with labels in a leading gutter.
4. **Trust badges → one divided strip.** Three icon-circle-over-label tiles
   became a single inline row.
5. **Logistics tiles → one inline strip row.** Four metrics, one row.

The signature that carries the identity costs no vertical space: a brand→accent
gradient spine down the sheet's inline-start edge, and an accent spine on the
description block above it.

## The price gate (017)

Both `v1/CostPanel.tsx` and `v2/CostPanel.tsx` read a resolved
`sku.showPrice` (SKU override, else the product's default — resolved
server-side, see `CatalogProductService.build`). When it is `false` the price
widget is replaced with a `ContactManagers` block (phone `tel:` link + a small
WhatsApp button, both from `lib/site.ts`'s `CONTACT`), and the ROI calculator
and JSON-LD `AggregateOffer` for that SKU are suppressed too — no figure
derived from the hidden price is allowed to leak elsewhere on the page.
Dropshipping-only: wholesale rows never reach the public product page at all.
