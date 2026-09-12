/**
 * Prints the real pixel size of every captured screenshot, and writes them to
 * public/shots/sizes.json.
 *
 * Content files must declare a screenshot's intrinsic width and height —
 * `next/image` uses them to reserve the box, and a guessed pair makes the
 * article jump as each image decodes. The captures are CROPPED to the
 * dashboard's content region, so their height varies with the page: there is
 * no constant to hard-code, which is why this exists.
 *
 *   node scripts/shot-sizes.mjs
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "shots");

/** PNG header: width and height are two big-endian uint32 at byte 16. */
function pngSize(buffer) {
  return { w: buffer.readUInt32BE(16), h: buffer.readUInt32BE(20) };
}

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (entry.name.endsWith(".png")) out.push(full);
  }
  return out;
}

const files = (await walk(OUT)).sort();
const sizes = {};
for (const file of files) {
  const key = relative(OUT, file).split("\\").join("/");
  sizes[key] = pngSize(await readFile(file));
  console.log(key.padEnd(46), `${sizes[key].w}x${sizes[key].h}`);
}
await writeFile(join(OUT, "sizes.json"), JSON.stringify(sizes, null, 2) + "\n");
console.log(`\n${files.length} screenshots.`);
