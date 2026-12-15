#!/usr/bin/env node
// Puts the pose tracker's files where the app serves them from: public/pose/ (docs/FORM_CHECK.md).
//   public/pose/wasm/*                      copied from the @mediapipe/tasks-vision package (the ES module
//                                           variant only: the worker is a module worker, see worker.ts)
//   public/pose/pose_landmarker_{lite,full}.task   downloaded from Google's model bucket
// Every file is checked against the sha256 below, so a model that changes upstream under a
// "latest" URL fails the build instead of changing what the app ships. Already present and
// matching files are left alone, so a second run is offline. `--check` only verifies.
//
//   node scripts/fetch-pose-assets.mjs [--check]
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'public', 'pose')
const pkg = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const MODELS = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker'

export const FILES = [
  { to: 'pose_landmarker_lite.task', url: `${MODELS}/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`,
    sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a' },
  { to: 'pose_landmarker_full.task', url: `${MODELS}/pose_landmarker_full/float16/latest/pose_landmarker_full.task`,
    sha256: '4eaa5eb7a98365221087693fcc286334cf0858e2eb6e15b506aa4a7ecdcec4ad' },
  ...[
    ['vision_wasm_module_internal.js', '046d9379701c7dfe637daa64abfa9a7202b5600ce1ea59a8fed86a57bb7a35e7'],
    ['vision_wasm_module_internal.wasm', '14066d89e6339d0a5957754adb33f95e2e8b68a1276183d77dc7125e360cf48f']
  ].map(([n, sha256]) => ({ to: join('wasm', n), from: join(pkg, n), sha256 }))
]

const sha = buf => createHash('sha256').update(buf).digest('hex')
const checkOnly = process.argv.includes('--check')
let bad = 0

for (const f of FILES) {
  const dest = join(out, f.to)
  if (existsSync(dest) && sha(readFileSync(dest)) === f.sha256) continue
  if (checkOnly) { console.error(`pose assets: ${f.to} is missing or changed`); bad++; continue }
  mkdirSync(dirname(dest), { recursive: true })
  let buf
  if (f.from) {
    if (!existsSync(f.from)) { console.error(`pose assets: ${f.from} not found, run npm install first`); bad++; continue }
    buf = readFileSync(f.from)
  } else {
    const r = await fetch(f.url)
    if (!r.ok) { console.error(`pose assets: ${f.url} answered ${r.status}`); bad++; continue }
    buf = Buffer.from(await r.arrayBuffer())
  }
  if (sha(buf) !== f.sha256) { console.error(`pose assets: ${f.to} does not match its pinned sha256 (got ${sha(buf)})`); bad++; continue }
  writeFileSync(dest, buf)
  console.log(`pose assets: ${f.to} (${buf.length} bytes)`)
}
if (bad) process.exit(1)
