/**
 * A minimal ZIP writer (store method, no compression).
 *
 * WHY THIS EXISTS: `.xlsx` is a ZIP of XML parts, and shipping a real
 * spreadsheet is the difference between "export" and "a CSV wearing a hat" —
 * multiple sheets, frozen headers, currency and percent formats, autofilter.
 * Every library that does this (JSZip, SheetJS, ExcelJS) is 200KB-1MB of
 * client bundle, and the project rule is that dependency changes are the
 * owner's call, not mine. A store-only ZIP is ~90 lines and no bundle cost.
 *
 * Store, not deflate, on purpose: DEFLATE would need a compressor (or
 * CompressionStream, which Safari only shipped recently). A report sheet is
 * tens of KB of XML that the user downloads over a local click, so the size
 * saved is not worth an implementation that silently produces corrupt archives
 * on one browser. Everything that opens .xlsx reads stored entries.
 *
 * Not implemented, deliberately: ZIP64. A single report sheet cannot approach
 * 4GB or 65,535 entries, and the export flow caps rows long before then.
 */

/** CRC-32 (IEEE 802.3), table built once on first use. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  /** Path inside the archive, forward slashes, no leading slash. */
  name: string;
  data: Uint8Array;
}

/** MS-DOS packed date/time, which is what the ZIP local header carries. */
function dosDateTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (Math.floor(d.getSeconds() / 2) & 0x1f),
    date: (((d.getFullYear() - 1980) & 0x7f) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

class ByteWriter {
  private chunks: Uint8Array[] = [];
  length = 0;

  push(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.length += bytes.length;
  }

  u16(n: number): void {
    this.push(new Uint8Array([n & 0xff, (n >>> 8) & 0xff]));
  }

  u32(n: number): void {
    this.push(new Uint8Array([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]));
  }

  blob(type: string): Blob {
    // Copy into fresh ArrayBuffers: a Uint8Array view over a larger buffer
    // would otherwise hand Blob the whole backing store.
    return new Blob(
      this.chunks.map((c) => c.slice().buffer as ArrayBuffer),
      { type },
    );
  }
}

const utf8 = new TextEncoder();

/**
 * Build a ZIP archive from entries. Entry order is preserved, which matters for
 * OOXML: `[Content_Types].xml` conventionally comes first.
 */
export function zipStore(entries: ZipEntry[], mime = "application/zip"): Blob {
  const out = new ByteWriter();
  const { time, date } = dosDateTime(new Date());
  const central: Array<{ name: Uint8Array; crc: number; size: number; offset: number }> = [];

  for (const entry of entries) {
    const name = utf8.encode(entry.name);
    const crc = crc32(entry.data);
    const offset = out.length;

    out.u32(0x04034b50); // local file header
    out.u16(20); // version needed
    out.u16(0x0800); // flags: UTF-8 names
    out.u16(0); // method: store
    out.u16(time);
    out.u16(date);
    out.u32(crc);
    out.u32(entry.data.length); // compressed == uncompressed
    out.u32(entry.data.length);
    out.u16(name.length);
    out.u16(0); // extra field length
    out.push(name);
    out.push(entry.data);

    central.push({ name, crc, size: entry.data.length, offset });
  }

  const centralStart = out.length;
  for (const e of central) {
    out.u32(0x02014b50); // central directory header
    out.u16(20); // version made by
    out.u16(20); // version needed
    out.u16(0x0800);
    out.u16(0);
    out.u16(time);
    out.u16(date);
    out.u32(e.crc);
    out.u32(e.size);
    out.u32(e.size);
    out.u16(e.name.length);
    out.u16(0); // extra
    out.u16(0); // comment
    out.u16(0); // disk number start
    out.u16(0); // internal attrs
    out.u32(0); // external attrs
    out.u32(e.offset);
    out.push(e.name);
  }

  const centralSize = out.length - centralStart;
  out.u32(0x06054b50); // end of central directory
  out.u16(0);
  out.u16(0);
  out.u16(central.length);
  out.u16(central.length);
  out.u32(centralSize);
  out.u32(centralStart);
  out.u16(0); // archive comment

  return out.blob(mime);
}

export function encodeUtf8(s: string): Uint8Array {
  return utf8.encode(s);
}
