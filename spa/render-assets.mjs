// Rasterize the SVG sources in resources/ to the PNGs @capacitor/assets expects in assets/.
// Run: cd spa && node render-assets.mjs   (then: npx @capacitor/assets generate)
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

await mkdir('assets', { recursive: true });

const jobs = [
  ['resources/icon.svg', 'assets/icon-only.png', 1024],
  ['resources/icon-foreground.svg', 'assets/icon-foreground.png', 1024],
  ['resources/icon-background.svg', 'assets/icon-background.png', 1024],
  ['resources/splash.svg', 'assets/splash.png', 2732],
  ['resources/splash.svg', 'assets/splash-dark.png', 2732],
];

for (const [src, out, size] of jobs) {
  await sharp(src, { density: 384 })
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(out);
  console.log(`✓ ${out} (${size}×${size})`);
}
console.log('done — now run: npx @capacitor/assets generate');
