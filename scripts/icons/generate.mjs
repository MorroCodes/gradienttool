/**
 * Regenerates the PWA / home-screen icons from public/favicon.svg.
 *
 *   npm i --no-save sharp        (sharp is not an app dependency)
 *   node scripts/icons/generate.mjs
 *
 * The favicon has rounded corners. Maskable and Apple icons must be full-bleed squares because the
 * operating system applies its own mask, so those are derived by dropping the corner radius.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const publicDir = path.join(root, 'public')
const favicon = fs.readFileSync(path.join(publicDir, 'favicon.svg'), 'utf8')
const fullBleed = favicon.replaceAll(/ rx="\d+"/g, '')

const icons = [
  { file: 'icons/icon-192.png', size: 192, svg: favicon },
  { file: 'icons/icon-512.png', size: 512, svg: favicon },
  { file: 'icons/icon-maskable-512.png', size: 512, svg: fullBleed },
  { file: 'apple-touch-icon.png', size: 180, svg: fullBleed },
]

fs.mkdirSync(path.join(publicDir, 'icons'), { recursive: true })
for (const { file, size, svg } of icons) {
  // A high density keeps the gradients and edges crisp when the 64-unit viewBox is scaled up.
  await sharp(Buffer.from(svg), { density: (size / 64) * 72 })
    .resize(size, size)
    .png()
    .toFile(path.join(publicDir, file))
  console.log('wrote', file, `${size}x${size}`)
}
