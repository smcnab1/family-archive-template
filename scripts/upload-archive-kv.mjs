#!/usr/bin/env node
// Upload an archive.json and a folder of sources and images to a KV namespace.
// The archive JSON is stored at KV key archive/base. Each file is stored at files/<relative path>,
// which the Worker serves at /data/<relative path>. File paths inside the JSON are rewritten to
// paths relative to the files folder (backslashes, a leading "./" or "/data/" are normalised).
// Dry run by default: it writes the rewritten JSON and a file list to --out, and uploads nothing
// unless --apply is given.
//
//   node scripts/upload-archive-kv.mjs --archive ../private/archive.json --files ../private/data \
//     --config wrangler.private.jsonc [--binding KV_BUCKET] [--remote] [--apply] [--out ../private/kv-upload]
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileKey } from '../storage.js'

const args = process.argv.slice(2)
const flag = name => args.includes('--' + name)
const option = (name, fallback) => {
  const i = args.indexOf('--' + name)
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
if (flag('help') || !option('archive') || !option('config')) {
  console.log('Usage: node scripts/upload-archive-kv.mjs --archive <archive.json> [--files <folder>] --config <wrangler config> [--binding KV_BUCKET] [--remote] [--apply] [--out <folder>]')
  process.exit(2)
}

const archivePath = resolve(option('archive'))
const filesDir = option('files') ? resolve(option('files')) : null
const config = option('config')
const binding = option('binding', 'KV_BUCKET')
const remote = flag('remote')
const apply = flag('apply')
const out = resolve(option('out', 'kv-upload-output'))

const types = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8',
}
const filePattern = /\.(pdf|png|jpe?g|webp|gif|csv|md|txt)$/i

function normalise(value) {
  let path = value.replaceAll('\\', '/').replace(/^\.\//, '')
  if (path.startsWith('/data/')) path = path.slice('/data/'.length)
  return path
}
const looksLikeFile = value => !/^https?:\/\//i.test(value) && !value.startsWith('data:') &&
  (filePattern.test(value) || /^(media|sources)\//.test(normalise(value)))

const archive = JSON.parse(readFileSync(archivePath, 'utf8'))
if (!archive || typeof archive !== 'object' || Array.isArray(archive) || !archive.people || typeof archive.people !== 'object') {
  throw new Error('The archive file must be a JSON object with a "people" section.')
}

function walk(dir) {
  const found = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) found.push(...walk(full))
    else if (entry.isFile()) found.push(full)
  }
  return found
}
const files = filesDir ? walk(filesDir).map(full => {
  const path = relative(filesDir, full).split(sep).join('/')
  const extension = path.includes('.') ? path.split('.').pop().toLowerCase() : ''
  return { path, full, size: statSync(full).size, type: types[extension] || 'application/octet-stream',
    sha256: createHash('sha256').update(readFileSync(full)).digest('hex') }
}) : []
const tooBig = files.filter(f => f.size > 25 * 1024 * 1024)
if (tooBig.length) throw new Error('KV values are limited to 25 MiB: ' + tooBig.map(f => f.path).join(', '))
const unservable = files.filter(f => fileKey('/data/' + encodeURIComponent(f.path)) !== 'files/' + f.path)
if (unservable.length) throw new Error('These file names cannot be served, rename them first: ' + unservable.map(f => f.path).join(', '))
const present = new Set(files.map(f => f.path))
const byName = new Map()
for (const f of files) {
  const name = f.path.split('/').pop()
  byName.set(name, byName.has(name) ? null : f.path)
}

let rewritten = 0
const referenced = new Set()
function rewrite(value) {
  if (typeof value === 'string') {
    if (!looksLikeFile(value)) return value
    let path = normalise(value)
    // A bare file name, such as a picture id with its extension, is matched to the only file with that name.
    if (!present.has(path) && !path.includes('/') && byName.get(path)) path = byName.get(path)
    if (path !== value) rewritten++
    referenced.add(path)
    return path
  }
  if (Array.isArray(value)) return value.map(rewrite)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewrite(v)]))
  return value
}
const output = rewrite(archive)
const body = JSON.stringify(output)
if (Buffer.byteLength(body) > 25 * 1024 * 1024) throw new Error('The archive JSON is over the 25 MiB KV value limit.')
const missing = filesDir ? [...referenced].filter(path => !present.has(path)) : []

mkdirSync(out, { recursive: true })
const jsonOut = join(out, 'archive.base.json')
writeFileSync(jsonOut, body)
writeFileSync(join(out, 'files.json'), JSON.stringify(files.map(({ full, ...rest }) => ({ ...rest, key: 'files/' + rest.path })), null, 2) + '\n')

console.log('Archive: ' + Object.keys(archive.people).length + ' people, ' + Buffer.byteLength(body) + ' bytes, ' + rewritten + ' paths rewritten')
console.log('Files: ' + files.length + ' (' + files.reduce((n, f) => n + f.size, 0) + ' bytes)')
if (missing.length) console.log('Referenced but not found in the files folder (' + missing.length + '):\n  ' + missing.join('\n  '))
console.log('Target: ' + (remote ? 'REMOTE' : 'local') + ' KV binding ' + binding + ' using ' + config)
console.log('Plan written to ' + out)

if (!apply) {
  console.log('Dry run. Add --apply to upload to KV.')
  process.exit(0)
}

const wrangler = list => {
  const result = spawnSync('npx', ['wrangler', ...list], { stdio: 'inherit' })
  if (result.status !== 0) throw new Error('wrangler ' + list.slice(0, 3).join(' ') + ' failed')
}
const scope = remote ? '--remote' : '--local'
wrangler(['kv', 'key', 'put', 'archive/base', '--path', jsonOut, '--binding', binding, scope, '--config', config, '--metadata', JSON.stringify({ contentType: 'application/json' })])
for (const file of files) {
  wrangler(['kv', 'key', 'put', 'files/' + file.path, '--path', file.full, '--binding', binding, scope, '--config', config, '--metadata', JSON.stringify({ contentType: file.type })])
}
console.log('Upload finished. Check the site before removing your local copy.')
