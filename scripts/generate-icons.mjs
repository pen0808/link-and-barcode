// Generates the raster favicon and Apple touch icon from src/app/icon.svg.
// Run with: node scripts/generate-icons.mjs
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import sharp from "sharp";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "app");
const svg = await readFile(join(appDir, "icon.svg"));

const sizes = [16, 32, 48];
const images = await Promise.all(
  sizes.map(async (size) => ({
    size,
    png: await sharp(svg).resize(size, size).png({ compressionLevel: 9 }).toBuffer(),
  })),
);

// PNG-encoded ICO: 6-byte header + 16-byte directory entries + PNG payloads.
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(images.length, 4);

let offset = 6 + images.length * 16;
const entries = images.map(({ size, png }) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size === 256 ? 0 : size, 0);
  entry.writeUInt8(size === 256 ? 0 : size, 1);
  entry.writeUInt8(0, 2); // color palette
  entry.writeUInt8(0, 3); // reserved
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += png.length;
  return entry;
});

await writeFile(
  join(appDir, "favicon.ico"),
  Buffer.concat([header, ...entries, ...images.map((image) => image.png)]),
);

const appleIcon = await sharp(svg).resize(180, 180).png({ compressionLevel: 9 }).toBuffer();
await writeFile(join(appDir, "apple-icon.png"), appleIcon);

console.log("Generated favicon.ico (16/32/48) and apple-icon.png (180)");
