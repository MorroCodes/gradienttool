// Downloads the bundled text fonts from Fontshare into public/fonts/ (git-ignored).
//
// Fontshare's "closed source" fonts (ITF Free Font License) may be self-hosted on your own site,
// but not redistributed, so the .woff2 files are fetched at build time and never committed.
// Failing to download is not fatal: the app falls back to system fonts for the missing faces.
//
//   node scripts/fonts/fetch.mjs          fetch what is missing
//   node scripts/fonts/fetch.mjs --force  fetch everything again

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const outDir = join(root, 'public', 'fonts')
const faces = JSON.parse(readFileSync(join(root, 'src', 'fonts', 'bundled.json'), 'utf8'))
const force = process.argv.includes('--force')

/** Must match `fontFileName` in src/fonts/bundled.ts. */
const fileName = (f) => `${f.slug}-${f.weight}${f.italic ? 'i' : ''}.woff2`

/** Fontshare numbers italics as weight + 1 (401 is the italic of 400). */
const styleParam = (f) => (f.italic ? f.weight + 1 : f.weight)

async function download(face) {
  const css = await (await fetch(`https://api.fontshare.com/v2/css?f[]=${face.slug}@${styleParam(face)}&display=swap`)).text()
  const url = /url\('?(\/\/[^')]+\.woff2)'?\)/.exec(css)?.[1]
  if (!url) throw new Error('no woff2 url in the stylesheet')
  const res = await fetch(`https:${url}`)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  // woff2 magic number
  if (bytes.subarray(0, 4).toString('latin1') !== 'wOF2') throw new Error('not a woff2 file')
  writeFileSync(join(outDir, fileName(face)), bytes)
}

mkdirSync(outDir, { recursive: true })
const todo = faces.filter((f) => force || !existsSync(join(outDir, fileName(f))))
const unique = [...new Map(todo.map((f) => [fileName(f), f])).values()]
if (unique.length === 0) {
  console.log(`[fonts] ${faces.length} faces already in public/fonts`)
  process.exit(0)
}

let failed = 0
for (let i = 0; i < unique.length; i += 6) {
  await Promise.all(
    unique.slice(i, i + 6).map((face) =>
      download(face).catch((err) => {
        failed++
        console.warn(`[fonts] ${face.name}: ${err.message}`)
      }),
    ),
  )
}
console.log(`[fonts] fetched ${unique.length - failed}/${unique.length} faces into public/fonts`)
if (failed) console.warn('[fonts] some fonts are missing; text using them falls back to a system font. Re-run `npm run fonts` when online.')
