import { crc32 } from 'node:zlib';
import { zipStore } from './zip';

describe('zipStore', () => {
  it('writes a central directory that points back at every file', () => {
    const files = [
      { name: '1-a.pdf', data: Buffer.from('%PDF-one') },
      { name: '2-b.png', data: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
    ];
    const zip = zipStore(files);
    const end = zip.length - 22;
    expect(zip.readUInt32LE(end)).toBe(0x06054b50);
    expect(zip.readUInt16LE(end + 10)).toBe(2);
    let at = zip.readUInt32LE(end + 16);
    for (const f of files) {
      expect(zip.readUInt32LE(at)).toBe(0x02014b50);
      expect(zip.readUInt32LE(at + 16)).toBe(crc32(f.data));
      const nameLen = zip.readUInt16LE(at + 28);
      expect(zip.toString('ascii', at + 46, at + 46 + nameLen)).toBe(f.name);
      const local = zip.readUInt32LE(at + 42);
      expect(zip.readUInt32LE(local)).toBe(0x04034b50);
      const start = local + 30 + nameLen;
      expect(zip.subarray(start, start + f.data.length)).toEqual(f.data);
      at += 46 + nameLen;
    }
    expect(at).toBe(end);
  });
});
