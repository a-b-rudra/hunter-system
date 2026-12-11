import sharp from "sharp";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(root, "icons/icon.svg");

for (const size of [180, 192, 512]) {
  await sharp(source).resize(size, size).png().toFile(resolve(root, `icons/icon-${size}.png`));
}

const maskableSize = 512;
const inset = Math.round(maskableSize * 0.1);
const markSize = maskableSize - inset * 2;
const mark = await sharp(source).resize(markSize, markSize).png().toBuffer();
await sharp({
  create: {
    width: maskableSize,
    height: maskableSize,
    channels: 4,
    background: "#050814",
  },
}).composite([{ input: mark, left: inset, top: inset }])
  .png()
  .toFile(resolve(root, "icons/icon-512-maskable.png"));

console.log("Generated 180, 192, 512 and maskable Hunter icons.");
