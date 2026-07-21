# Image Search — what it takes to actually finish it

**Status: NOT BUILT. Deliberately deferred.**
The search overlay currently offers a drop zone and says image search is coming.
That copy is honest — there is no engine behind it. This document is everything
needed to build one, so the decision can be made on numbers instead of vibes.

**Scope of the ask:** "search by image, literally, front and back" — a shopper
drags a photo (or pastes / uploads one, optionally plus text) and gets matching
products from the catalog.

---

## 1. The thing to understand before choosing anything

"Search by image" is two completely different products wearing the same name.

| | **Find THIS item** | **Find items that LOOK LIKE this** |
|---|---|---|
| Question answered | "Is this exact product in your catalog?" | "What do you have in this style?" |
| Typical input | A screenshot from a competitor, a supplier photo | A lifestyle photo, an inspiration shot |
| Correct engine | Perceptual hashing | Vector embeddings |
| Fails at | Different angle, different model, restyled shot | Exact-duplicate precision |
| Infra | A column in MySQL | A model + a vector index |
| Cost | ~zero | real, recurring |

Picking the wrong one produces a feature that technically works and is useless.
**Decide which question the shopper is asking before writing a line of code.**

For a COD dropshipping catalog my read is that most of the value is in
Option A: the user's own supplier photo or a competitor's ad screenshot, asking
"do you stock this?". That is a near-duplicate problem, not a style problem.

---

## 2. Current state of the codebase

What already exists and can be reused:

| Piece | Where | Notes |
|---|---|---|
| Search overlay UI | `products-frontend/src/components/shell/SearchOverlay.tsx` | Has the drop zone; needs wiring to a real endpoint. |
| Text search | `backend/src/catalog/catalog.search.service.ts` | MySQL `FULLTEXT` on `title_ar/en/ru`. |
| Product images | `products.thumbnail`, `products.images` (JSON) | **Remote URLs** on `dashboard.e-global-trading.com`, not local files. This matters — see §6. |
| Product count | 1,088 available, 1,074 with a thumbnail | Small. This is the single most important cost fact in this document. |
| Cache layer | `backend/src/cache/cache.service.ts` | `getOrLoad` + single-flight, reusable for query-side caching. |

**1,074 images is a tiny corpus.** Almost every "you need a vector database"
recommendation online is written for millions of items. At this scale a
dedicated vector DB is unjustified — see §4.

---

## 3. Option A — Perceptual hashing (pHash / dHash)

### How it works
At index time, every product image is reduced to a 64-bit fingerprint derived
from its low-frequency visual structure (DCT of a 32×32 greyscale reduction).
Visually similar images produce fingerprints that differ in only a few bits.
At query time the uploaded image is hashed the same way and compared by
**Hamming distance** (count of differing bits).

- distance 0–5 → almost certainly the same image
- 6–12 → same product, different crop/compression/watermark
- 13+ → treat as no match

### What it is good at
Re-uploads, screenshots, resizes, re-compressions, watermarks, minor crops,
colour-shifted copies (with the right variant). This is exactly the
"competitor screenshot" case.

### What it cannot do
Different photo of the same product. Different angle. A product on a model vs
on white. It is not semantic — it does not know what a "handbag" is.

### Implementation

**Schema** (additive, one migration):
```sql
ALTER TABLE products
  ADD COLUMN phash BIGINT UNSIGNED NULL,
  ADD COLUMN phash_indexed_at TIMESTAMP NULL,
  ADD KEY idx_products_phash_pending (phash_indexed_at);
```
Note there is deliberately **no index on `phash` itself** — Hamming distance is
not a range query and B-trees cannot accelerate it. See the scan note below.

**Indexing job** — a queue consumer, not a request-path operation:
1. Fetch the product image (already remote — §6).
2. Decode, greyscale, resize 32×32, DCT, median-threshold → 64-bit hash.
3. `UPDATE products SET phash = ?, phash_indexed_at = NOW() WHERE id = ?`.
4. Re-run when `products.thumbnail` changes (hook the write path).

**Query path:**
```sql
SELECT id, slug, BIT_COUNT(phash ^ :queryHash) AS dist
FROM products
WHERE availability = 1 AND phash IS NOT NULL
HAVING dist <= 12
ORDER BY dist
LIMIT 24;
```
`BIT_COUNT(a ^ b)` is a full scan of the `phash` column. **At 1,074 rows that is
sub-millisecond and completely fine.** It stays fine to roughly 100k rows. Past
~500k, move to BK-tree bucketing or split the hash into 4×16-bit bands with an
index per band and query them as an OR — but that is a problem for a catalog
5× larger than this one, and should not be pre-built now.

### Tools

| Need | Option | Licence | Cost |
|---|---|---|---|
| Image decode/resize in Node | `sharp` | Apache-2.0 | Free |
| Hashing | `sharp` + ~40 lines of DCT, or `image-hash` | — | Free |
| Job queue | Kafka (already in this stack) or a DB-polled worker | — | Free |

> ⚠️ **`sharp` is a new dependency with a native binary.** Per doctrine §2.4 it
> does not get added without explicit approval. It is the standard choice
> (libvips, used by Next.js itself), but the decision is the owner's.

### Cost
**Effectively zero.** No external service, no GPU, no per-query fee. One
backfill pass over ~1,074 images (a few minutes of CPU), then a hash per
product edit. Storage: 8 bytes per product.

### Effort
**~2–3 days.** Migration + hashing worker + backfill + query resolver +
wiring the existing drop zone + tests.

---

## 4. Option B — Vector embeddings (CLIP / SigLIP)

### How it works
A vision model maps every product image into a ~512–1152-dimension vector where
visual/semantic similarity is proximity. The uploaded image is embedded the same
way; results are ranked by cosine similarity.

Crucially, CLIP-family models embed **text into the same space**, which unlocks
the "image + optional text" input the spec asks for — e.g. upload a bag photo,
type "in black", and get black bags. pHash cannot do this at all.

### Sub-options

**B1 — Self-hosted model.** Run SigLIP or OpenCLIP behind a small Python
service (FastAPI + `transformers`/`onnxruntime`).
- CPU inference: ~100–300 ms/image. Acceptable at this traffic.
- GPU: unnecessary for 1k images and this query volume.
- Cost: **one extra always-on container**, ~2 GB RAM. On a VPS that is roughly
  **$10–25/month**, or free if it shares an existing box.
- Adds a **Python service to a TypeScript stack** — a real operational cost
  (second runtime, second deploy pipeline, second dependency tree).

**B2 — Hosted embedding API.** Call a provider per image.
- No infra, but a per-call fee and an external dependency on the hot path.
- Indexing 1,074 images is a **one-off, trivially cheap** call volume.
- Ongoing cost is per *search*, not per product.
- ⚠️ Multimodal embedding pricing changes often — **get a current quote before
  committing.** At the volumes here (say 5k searches/month) this lands in the
  low single-digit dollars per month for most providers, but verify.

### Where the vectors live

**Do NOT provision a vector database for 1,074 vectors.** Options in order of
sanity at this scale:

1. **In-process memory.** 1,074 × 768 floats ≈ 3 MB. Load on boot, brute-force
   cosine similarity — sub-millisecond. Zero infra. **This is the right answer
   at current scale.** Rebuild on change; it is 3 MB.
2. **Redis** (already in the stack) as the vector store — survives restarts,
   shared across API instances.
3. **A real vector DB** (pgvector / Qdrant / Milvus) — justified past ~1M
   vectors or when filtered-ANN gets complex. Not now.

### Cost summary

| Line item | One-off | Monthly |
|---|---|---|
| B1 self-hosted, own container | 0 | $10–25 |
| B1 self-hosted, existing box | 0 | ~0 |
| B2 hosted API — indexing 1,074 images | cents | — |
| B2 hosted API — ~5k searches/mo | — | low single digits $ (verify) |
| Vector storage (in-process) | 0 | 0 |

### Effort
**~1–2 weeks** for B1 (new service, deploy, model choice, evaluation),
**~4–5 days** for B2.

---

## 5. Recommendation

**Ship Option A, and only add Option B if the logs say you need it.**

Reasoning:
1. The dominant real-world query ("do you stock this exact thing?") is a
   near-duplicate problem, which pHash solves properly.
2. It costs nothing, adds no service, no GPU, no vendor, no Python runtime.
3. It is 2–3 days, not 2 weeks.
4. **It is not wasted work if you later add B.** The two combine well: pHash
   gives an exact-match short-circuit that runs first and skips embedding
   entirely on a hit — cheaper AND more precise than CLIP alone on that case.
5. Instrument it. Log every image search, its top distance, and whether the
   user clicked a result. After a month you will know from data whether
   shoppers are asking "this one?" or "something like this?" — and *that* is
   what should trigger the CLIP spend.

Do not build B first on the theory that it is "better". It is better at a
different question, and you do not yet have evidence shoppers are asking it.

---

## 6. Things that will bite, whichever option is chosen

1. **Product images are remote.** They live on
   `dashboard.e-global-trading.com`, not on this server. The indexing worker
   must fetch over HTTP with a timeout, retry with backoff, and a concurrency
   cap — hammering that host with 1,074 parallel requests will look like an
   attack. Rate-limit to ~5 concurrent.
2. **14 products have no thumbnail.** They can never match. Exclude them
   explicitly rather than letting them fail silently.
3. **Uploads are untrusted input — this is the real security surface.**
   - Cap size (≤ 8 MB) *before* reading the body.
   - Validate by decoding, never by `Content-Type` or file extension.
   - Re-encode every upload before processing — this neutralises polyglot
     files and malicious payloads in image metadata.
   - Treat image parsing as attack surface; keep `sharp`/libvips patched.
   - Rate-limit per IP. Image search is orders of magnitude more expensive
     than text search and is therefore a cheap DoS lever if left open.
   - **Never persist user uploads** unless there is a stated reason. A hash
     needs no storage, and storing shopper photos creates a privacy
     obligation nobody asked for.
4. **Idempotency + caching.** Hash the uploaded bytes; use that as the cache
   key for results. Ten shoppers uploading the same viral product screenshot
   should cost one computation. Fits the existing `CacheService.getOrLoad`
   single-flight exactly.
5. **The "no match" path is a product decision, not an error.** Decide up
   front: show nothing, show nearest-regardless, or fall back to text search
   on the optional text field. Silence reads as broken.
6. **Backfill is a cold path** (doctrine §5) — run it off-peak, batched, and
   resumable via `phash_indexed_at IS NULL`.

---

## 7. Decision checklist

- [ ] Which question are we answering — "this exact one?" or "this style?" (§1)
- [ ] Approve adding `sharp` (native dependency, doctrine §2.4)
- [ ] Approve the additive migration (`phash`, `phash_indexed_at`)
- [ ] Confirm the image host tolerates a rate-limited backfill crawl
- [ ] Decide the no-match UX
- [ ] Agree instrumentation before shipping, so Option B is a data decision

---

*Cost figures are order-of-magnitude planning aids, not quotes. Hosted model
pricing moves frequently — re-check current rates before committing budget.*
