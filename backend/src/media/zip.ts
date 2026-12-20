import { crc32 } from 'node:zlib';

/**
 * A store-only (uncompressed) zip. Proofs are JPG/PNG/WebP/PDF, already
 * compressed, so deflating would cost CPU for almost nothing. Names must be
 * ASCII and server-generated; no zip64 (callers cap the total in megabytes).
 */
export function zipStore(files: Array<{ name: string; data: Buffer }>): Buffer {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBytes = Buffer.from(name, 'ascii');
    // Fields shared by the local header and the central directory entry:
    // version, flags, method (0 = store), time, date (1980-01-01), crc, sizes.
    const meta = Buffer.alloc(26);
    meta.writeUInt16LE(20, 0);
    meta.writeUInt16LE(0x21, 8);
    meta.writeUInt32LE(crc32(data), 10);
    meta.writeUInt32LE(data.length, 14);
    meta.writeUInt32LE(data.length, 18);
    meta.writeUInt16LE(nameBytes.length, 22);

    const local = Buffer.alloc(4);
    local.writeUInt32LE(0x04034b50, 0);
    parts.push(local, meta, nameBytes, data);

    const central = Buffer.alloc(6);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    const tail = Buffer.alloc(14); // comment, disk, attributes, local offset
    tail.writeUInt32LE(offset, 10);
    directory.push(central, meta, tail, nameBytes);

    offset += local.length + meta.length + nameBytes.length + data.length;
  }
  const dir = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}
