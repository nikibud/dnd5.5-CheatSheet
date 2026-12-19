// Renders public/favicon.svg into the PNG/ICO icons the manifest and iOS need.
// Run with `npm run icons` after changing the SVG; the PNGs are committed.
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';

const svg = await readFile(new URL('../public/favicon.svg', import.meta.url));
const out = (name) => new URL(`../public/${name}`, import.meta.url).pathname;
const bg = { r: 0x5b, g: 0x2a, b: 0x1a, alpha: 1 };

for (const size of [64, 192, 512]) {
  await sharp(svg, { density: 300 }).resize(size, size).png().toFile(out(`pwa-${size}x${size}.png`));
}

// Maskable: keep the art inside the 80% safe zone on a full-bleed background.
const inner = await sharp(svg, { density: 300 }).resize(400, 400).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: bg } })
  .composite([{ input: inner, gravity: 'center' }])
  .png()
  .toFile(out('maskable-icon-512x512.png'));

// iOS ignores transparency (shows black), so flatten onto the background colour.
await sharp(svg, { density: 300 }).resize(180, 180).flatten({ background: bg }).png()
  .toFile(out('apple-touch-icon-180x180.png'));

// favicon.ico for old browsers: a single 32x32 PNG wrapped in an ICO header.
const png32 = await sharp(svg, { density: 300 }).resize(32, 32).png().toBuffer();
const header = Buffer.alloc(22);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4);
header.writeUInt8(32, 6); header.writeUInt8(32, 7); header.writeUInt8(0, 8); header.writeUInt8(0, 9);
header.writeUInt16LE(1, 10); header.writeUInt16LE(32, 12);
header.writeUInt32LE(png32.length, 14); header.writeUInt32LE(22, 18);
await writeFile(out('favicon.ico'), Buffer.concat([header, png32]));
console.log('Icons written to public/');
