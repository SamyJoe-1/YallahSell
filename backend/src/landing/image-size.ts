/**
 * Intrinsic pixel dimensions of an image, read from its own header.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THIS EXISTS AT ALL
 * ═════════════════════════════════════════════════════════════════════════════
 * `LandingImage.width` and `.height` are REQUIRED by the public payload, and
 * the storefront's comment says why: they are what stops the gallery reflowing
 * when a photo loads, on a page whose visitor arrived from a paid ad on a phone.
 * Cumulative layout shift there is not a lint warning, it is the thing that
 * moves the Buy button out from under someone's thumb.
 *
 * Nothing in the catalogue stores them. `products.thumbnail` / `products.images`
 * are URLs and the media uploader records no metadata. So they are MEASURED —
 * because the alternative is writing 1200×1200 into every row and calling it
 * data, which is the exact class of fake information this build was told to
 * remove rather than propagate.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHERE THIS RUNS, AND WHY THE COST IS FINE
 * ═════════════════════════════════════════════════════════════════════════════
 * SAVE TIME ONLY, never on a render. A seller saves a landing page a handful of
 * times; the page is then served from a cached document that already holds the
 * numbers. A local upload costs one `read` of the first 64KB; a legacy absolute
 * URL (V1 rows carry those — see `absoluteMediaUrl`) costs one ranged GET with
 * a hard timeout.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * NO NEW DEPENDENCY
 * ═════════════════════════════════════════════════════════════════════════════
 * Doctrine §2.4 — dependencies are not added without approval. The four formats
 * the uploader accepts as photographs (PNG, JPEG, GIF, WebP) declare their size
 * in the first bytes of a documented header, and reading four headers is less
 * code than the wrapper around a library would be.
 *
 * SVG is deliberately unsupported: it has no intrinsic pixel size, only a
 * viewBox, and a vector in a product gallery is not a case worth guessing at.
 */

import { open } from 'node:fs/promises';
import path from 'node:path';

export interface ImageSize {
  width: number;
  height: number;
}

/** Enough for every header below, including a JPEG with a fat EXIF block. */
const HEAD_BYTES = 65_536;

/** A slow or hostile host must not hold a save open. */
const FETCH_TIMEOUT_MS = 4_000;

/**
 * Measure one image reference.
 *
 * Returns null when the size cannot be established — a format without one, an
 * unreachable host, a truncated file. The caller decides what that means; this
 * function does not guess, because a guessed dimension is worse than a refused
 * one (it renders, it looks right, and it shifts the layout in production).
 */
export async function imageSize(ref: string): Promise<ImageSize | null> {
  try {
    const head = /^https?:\/\//i.test(ref)
      ? await headFromUrl(ref)
      : await headFromDisk(ref);
    return head ? parse(head) : null;
  } catch {
    // Every failure is the same answer to the caller: "unknown". Logging lives
    // in the service, which knows which page and which seller is affected.
    return null;
  }
}

/**
 * Root-relative uploads (`/uploads/<folder>/<uuid>.<ext>`) map to
 * `storage/uploads/...` — see `MediaResolver.store` and the static mount in
 * `main.ts`.
 *
 * ▲ THE PREFIX CHECK IS A SECURITY CHECK, not tidiness. This function is
 *   reachable from a value a seller can influence, and without it a stored
 *   `/uploads/../../.env` would be a file-read primitive. The resolved path is
 *   re-checked against the uploads root after normalisation, so `..` segments
 *   cannot climb out even if the prefix test is passed by a clever spelling.
 */
async function headFromDisk(ref: string): Promise<Buffer | null> {
  if (!ref.startsWith('/uploads/')) return null;

  const root = path.resolve(process.cwd(), 'storage', 'uploads');
  const target = path.resolve(root, ref.slice('/uploads/'.length));
  if (target !== root && !target.startsWith(root + path.sep)) return null;

  const fh = await open(target, 'r');
  try {
    const buf = Buffer.alloc(HEAD_BYTES);
    const { bytesRead } = await fh.read(buf, 0, HEAD_BYTES, 0);
    return bytesRead > 0 ? buf.subarray(0, bytesRead) : null;
  } finally {
    await fh.close();
  }
}

/**
 * Legacy V1 rows store absolute URLs. One ranged GET, aborted hard.
 *
 * `Range` is a request, not a promise: a server that ignores it sends the whole
 * body, so the stream is cut off manually once enough bytes have arrived rather
 * than trusting the header. Without that, one 40MB legacy image would be pulled
 * into memory to read eight bytes off the front of it.
 */
async function headFromUrl(url: string): Promise<Buffer | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { range: `bytes=0-${HEAD_BYTES - 1}` },
      redirect: 'follow',
    });
    if (!res.ok || !res.body) return null;

    const chunks: Buffer[] = [];
    let total = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      total += value.length;
      if (total >= HEAD_BYTES) {
        await reader.cancel();
        break;
      }
    }
    return total > 0 ? Buffer.concat(chunks, total) : null;
  } finally {
    clearTimeout(timer);
  }
}

function parse(b: Buffer): ImageSize | null {
  return png(b) ?? gif(b) ?? webp(b) ?? jpeg(b);
}

/** 8-byte signature, then a length + `IHDR`, then width and height as BE u32. */
function png(b: Buffer): ImageSize | null {
  if (b.length < 24) return null;
  if (b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a) {
    return null;
  }
  if (b.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

/** `GIF87a` / `GIF89a`, then the logical screen size as LE u16. */
function gif(b: Buffer): ImageSize | null {
  if (b.length < 10) return null;
  if (b.toString('ascii', 0, 3) !== 'GIF') return null;
  return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
}

/**
 * RIFF container with three payload shapes. All three are handled because the
 * uploader accepts `image/webp` and gives the encoder no say in which one a
 * seller's export produced.
 */
function webp(b: Buffer): ImageSize | null {
  if (b.length < 30) return null;
  if (b.toString('ascii', 0, 4) !== 'RIFF') return null;
  if (b.toString('ascii', 8, 12) !== 'WEBP') return null;

  const chunk = b.toString('ascii', 12, 16);

  if (chunk === 'VP8 ') {
    // Lossy. The 3-byte start code sits at 23; the dimensions follow as 14-bit
    // values with 2 scale bits above them.
    if (b.length < 30) return null;
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return {
      width: b.readUInt16LE(26) & 0x3fff,
      height: b.readUInt16LE(28) & 0x3fff,
    };
  }

  if (chunk === 'VP8L') {
    // Lossless. 14 bits of (width-1) then 14 of (height-1), packed across four
    // bytes after the 0x2f signature byte.
    if (b.length < 25 || b[20] !== 0x2f) return null;
    const bits = b.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >> 14) & 0x3fff) + 1,
    };
  }

  if (chunk === 'VP8X') {
    // Extended (animation, alpha, ICC). Canvas size as two 24-bit LE values,
    // each stored one less than the real dimension.
    if (b.length < 30) return null;
    const w = b[24] | (b[25] << 8) | (b[26] << 16);
    const h = b[27] | (b[28] << 8) | (b[29] << 16);
    return { width: w + 1, height: h + 1 };
  }

  return null;
}

/**
 * Walk the marker chain to the first Start-Of-Frame.
 *
 * The dimensions are NOT at a fixed offset — an EXIF or ICC block ahead of the
 * frame can be tens of kilobytes — so the segments are skipped by their own
 * declared lengths. `HEAD_BYTES` is the ceiling: an image whose SOF is past
 * 64KB reports unknown rather than being chased.
 */
function jpeg(b: Buffer): ImageSize | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;

  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      // Fill bytes (0xFF padding) are legal between segments; anything else
      // means the chain is broken and guessing further would be inventing.
      i++;
      continue;
    }
    const marker = b[i + 1];

    // Standalone markers carry no length.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    // Start of scan — the entropy-coded data begins and there is no SOF ahead.
    if (marker === 0xda || marker === 0xd9) return null;

    const len = b.readUInt16BE(i + 2);
    if (len < 2) return null;

    const isSof =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 && // DHT — Huffman tables
      marker !== 0xc8 && // JPG  — reserved
      marker !== 0xcc; //  DAC — arithmetic coding conditioning

    if (isSof) {
      // [marker][len:2][precision:1][height:2][width:2]
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}
