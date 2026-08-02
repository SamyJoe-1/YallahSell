# Product detail — versioned

`/product/[slug]` renders **one** of these. The route picks (see
`app/product/[slug]/page.tsx`):

| Folder | When it renders | What it is |
|---|---|---|
| `v1/` | **Default — every visitor, every crawler** | The card-stack layout. Live. |
| `v2/` | Only on `?version=2` | The deal-sheet rebuild. Preview/review only. |

```
/product/waterproof-shoe-cover              → v1
/product/waterproof-shoe-cover?version=2    → v2
```

The canonical URL emitted by `generateMetadata` is always the clean
`/product/[slug]`, so the preview query can never produce a duplicate URL in
search. `fetchProduct` is cached under the `catalog:product` tag regardless of
the query string — both layouts share one upstream call.

`ProductCard.tsx` sits outside both on purpose: it belongs to the listing and
home rails, not to the detail page, and is shared.

## Why the two are duplicated rather than sharing primitives

Each folder carries its own `Collapse`, `Tooltip`, `InfoTip`, `ImageLightbox`
and `ProductGallery`. That is deliberate: the moment one layout needs a change
to a shared primitive, the other one changes with it and stops being the thing
it was signed off as. While both are live candidates, they stay independent.

When one of them wins, delete the other and hoist the primitives back up.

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
