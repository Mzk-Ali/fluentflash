/**
 * Génère les icônes PNG de la PWA à partir de public/favicon.svg.
 * Usage : npm run icons
 */
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const BG = '#0b1120';

async function main() {
  const svg = await readFile(path.join(pub, 'favicon.svg'));

  // Icônes standard (coins arrondis transparents).
  for (const size of [192, 512]) {
    await sharp(svg, { density: 300 })
      .resize(size, size)
      .png()
      .toFile(path.join(pub, `icon-${size}.png`));
  }

  // iOS arrondit lui-même les coins et n'aime pas la transparence : fond plein.
  await sharp(svg, { density: 300 })
    .resize(180, 180)
    .flatten({ background: BG })
    .png()
    .toFile(path.join(pub, 'apple-touch-icon.png'));

  // Maskable : contenu réduit à 80 % au centre (zone sûre) sur fond plein.
  const inner = await sharp(svg, { density: 300 }).resize(410, 410).png().toBuffer();
  await sharp({ create: { width: 512, height: 512, channels: 4, background: BG } })
    .composite([{ input: inner, gravity: 'center' }])
    .png()
    .toFile(path.join(pub, 'icon-maskable-512.png'));

  console.log('Icônes générées dans public/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
