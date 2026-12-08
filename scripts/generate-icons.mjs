import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { PROJECT_ROOT } from '../server/config.js';

const publicDir = path.join(PROJECT_ROOT, 'public');
const assetsDir = path.join(PROJECT_ROOT, 'assets');
fs.mkdirSync(publicDir, { recursive: true });
fs.mkdirSync(assetsDir, { recursive: true });

// Warm Golden-Hour Polaroid Memory icon (512x512 master SVG)
const iconSvg = (rounded) => `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FBBF24"/>
      <stop offset="48%" stop-color="#EA580C"/>
      <stop offset="100%" stop-color="#9F1239"/>
    </linearGradient>
    <radialGradient id="glow" cx="30%" cy="22%" r="70%">
      <stop offset="0%" stop-color="#FEF3C7" stop-opacity="0.52"/>
      <stop offset="100%" stop-color="#FEF3C7" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="photoSky" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#1E1B4B"/>
      <stop offset="42%" stop-color="#C2410C"/>
      <stop offset="78%" stop-color="#F59E0B"/>
      <stop offset="100%" stop-color="#FDE68A"/>
    </linearGradient>
    <linearGradient id="hillBack" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#7C2D12"/>
      <stop offset="100%" stop-color="#431407"/>
    </linearGradient>
    <linearGradient id="hillFront" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#291510"/>
      <stop offset="100%" stop-color="#140A08"/>
    </linearGradient>
    <linearGradient id="cardBack" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFBEB" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="#FDE68A" stop-opacity="0.72"/>
    </linearGradient>
    <linearGradient id="cardFront" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#F8F3EC"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="145%">
      <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#3B0A0A" flood-opacity="0.38"/>
    </filter>
    <clipPath id="photoClip">
      <rect x="132" y="122" width="248" height="206" rx="14"/>
    </clipPath>
  </defs>

  <!-- Base Icon Canvas -->
  <rect x="0" y="0" width="512" height="512" rx="${rounded ? 116 : 0}" fill="url(#bg)"/>
  <rect x="0" y="0" width="512" height="512" rx="${rounded ? 116 : 0}" fill="url(#glow)"/>

  <!-- Subtle stacked back Polaroid -->
  <g transform="rotate(-11 256 266)" opacity="0.88">
    <rect x="110" y="100" width="292" height="328" rx="28" fill="url(#cardBack)"/>
  </g>

  <!-- Main Front Polaroid -->
  <g transform="rotate(4 256 260)" filter="url(#shadow)">
    <rect x="110" y="98" width="292" height="328" rx="28" fill="url(#cardFront)"/>

    <!-- Inner Photo Window -->
    <g clip-path="url(#photoClip)">
      <rect x="132" y="122" width="248" height="206" fill="url(#photoSky)"/>
      <!-- Glowing Sunset Sun -->
      <circle cx="294" cy="212" r="46" fill="#FEF3C7" opacity="0.28"/>
      <circle cx="294" cy="212" r="28" fill="#FFFBEB"/>
      <!-- Soft clouds -->
      <ellipse cx="195" cy="170" rx="44" ry="11" fill="#FDE68A" opacity="0.24"/>
      <ellipse cx="235" cy="186" rx="34" ry="8" fill="#FED7AA" opacity="0.2"/>
      <!-- Layered Mountains -->
      <path d="M126 330 L206 232 L276 286 L328 248 L392 330 Z" fill="url(#hillBack)"/>
      <path d="M126 330 L176 266 L246 310 L312 272 L392 330 Z" fill="url(#hillFront)"/>
    </g>

    <!-- Warm Heart Emblem in Polaroid Chin -->
    <path
      d="M256 392 C256 392 232 377 232 363 C232 355.5 238 350 245 350 C250 350 254 353 256 356.5 C258 353 262 350 267 350 C274 350 280 355.5 280 363 C280 377 256 392 256 392 Z"
      fill="#E11D48"
    />
  </g>

  <!-- Delicate Sparkle Glint -->
  <path
    d="M412 96 L418 114 L436 120 L418 126 L412 144 L406 126 L388 120 L406 114 Z"
    fill="#FFFBEB"
    opacity="0.92"
  />
</svg>
`;

function buildIco(pngBuffersWithSizes) {
  const count = pngBuffersWithSizes.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, data } of pngBuffersWithSizes) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // width (0 = 256)
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // height (0 = 256)
    entry.writeUInt8(0, 2); // color palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += data.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffersWithSizes.map((x) => x.data)]);
}

async function main() {
  const flatSvg = Buffer.from(iconSvg(false));
  const roundedSvg = Buffer.from(iconSvg(true));

  // iOS Home Screen icon (Apple applies its own squircle mask, so full-bleed square looks cleanest)
  await sharp(flatSvg).resize(180, 180).png().toFile(path.join(publicDir, 'apple-touch-icon.png'));
  await sharp(flatSvg).resize(192, 192).png().toFile(path.join(publicDir, 'icon-192.png'));
  await sharp(flatSvg).resize(512, 512).png().toFile(path.join(publicDir, 'icon-512.png'));

  // Windows Desktop multi-size ICO (with rounded squircle silhouette + transparent corners)
  const sizes = [256, 128, 64, 48, 32, 16];
  const frames = [];
  for (const size of sizes) {
    const data = await sharp(roundedSvg).resize(size, size).png().toBuffer();
    frames.push({ size, data });
  }
  const icoBuffer = buildIco(frames);
  fs.writeFileSync(path.join(assetsDir, 'kenangan.ico'), icoBuffer);

  console.log('Icons generated successfully:');
  console.log(' - public/apple-touch-icon.png (180x180)');
  console.log(' - public/icon-192.png');
  console.log(' - public/icon-512.png');
  console.log(' - assets/kenangan.ico (multi-size 16..256)');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
