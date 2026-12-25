import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import worker, { serve } from './worker.js'
import { loadArchive } from './storage.js'
import { fixture } from './test-storage.mjs'

const sample = JSON.parse(readFileSync('sample-data/archive.json', 'utf8'))
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const base = 'https://archive.example.test'

function kvFixture() {
  const values = new Map()
  return {
    async getWithMetadata(key) {
      const hit = values.get(key)
      return hit ? { value: hit.value.buffer.slice(hit.value.byteOffset, hit.value.byteOffset + hit.value.byteLength), metadata: hit.metadata } : { value: null, metadata: null }
    },
    async put(key, data, opts) {
      const bytes = new Uint8Array(data instanceof ArrayBuffer ? data : await new Response(data).arrayBuffer()).slice()
      values.set(key, { value: bytes, metadata: opts?.metadata || {} })
    },
    values,
  }
}

test('The base tree is read from KV key archive/base, falling back to the built-in sample', async () => {
  const f = fixture()
  const kv = kvFixture()
  const get = env => serve(new Request(base + '/api/archive'), env, 'user-1').then(r => r.json())
  assert.deepEqual((await get({ ...f.env, KV_BUCKET: kv })).people, sample.people)
  assert.deepEqual((await get(f.env)).people, sample.people)
  const stored = { ...sample, people: { one: { name: 'Stored Person', parents: [null, null] } } }
  await kv.put('archive/base', JSON.stringify(stored), { metadata: { contentType: 'application/json' } })
  assert.deepEqual((await get({ ...f.env, KV_BUCKET: kv })).people, stored.people)
  await kv.put('archive/base', '[1,2]', {})
  assert.equal((await serve(new Request(base + '/api/archive'), { ...f.env, KV_BUCKET: kv }, 'user-1')).status, 503)
})

test('SHARED_ARCHIVE_ID lets every allowed account view and edit one archive', async () => {
  const f = fixture()
  const archive = (env, user) => serve(new Request(base + '/api/archive'), env, user).then(r => r.json())
  const separate = f.env
  assert.notEqual((await archive(separate, 'account-a')).namespace, (await archive(separate, 'account-b')).namespace)

  const shared = { ...fixture().env, SHARED_ARCHIVE_ID: 'family' }
  const a = await archive(shared, 'account-a')
  const b = await archive(shared, 'account-b')
  assert.equal(a.namespace, b.namespace)
  const headers = { 'x-archive-namespace': a.namespace, origin: base, 'content-type': 'application/json' }
  const imported = { people: { p1: { name: 'Imported Person' } }, links: {}, memo: {}, records: {}, imports: { g1: true } }
  const put = await serve(new Request(base + '/api/state', { method: 'PUT', headers, body: JSON.stringify({ rev: 0, data: imported, label: 'Import GEDCOM' }) }), shared, 'account-a')
  assert.equal(put.status, 200)
  assert.deepEqual(await (await serve(new Request(base + '/api/state', { headers }), shared, 'account-b')).json(), { rev: 1, data: imported })
  const edit = await serve(new Request(base + '/api/state', { method: 'PUT', headers, body: JSON.stringify({ rev: 1, data: { ...imported, memo: { r1: { text: 'Checked', flag: false } } }, label: 'Edit' }) }), shared, 'account-b')
  assert.equal(edit.status, 200)
  assert.equal((await (await serve(new Request(base + '/api/state', { headers }), shared, 'account-a')).json()).rev, 2)
})

test('Stored sources and images are served from KV behind the sign-in check', async () => {
  const f = fixture()
  const kv = kvFixture()
  await kv.put('files/media/example.png', png, { metadata: { contentType: 'image/png' } })
  await kv.put('files/sources/Documents/example.pdf', Buffer.from('%PDF-1.7\n%%EOF'), { metadata: { contentType: 'application/pdf' } })
  const env = { DB: f.env.DB, KV_BUCKET: kv }
  const get = (path, method = 'GET') => serve(new Request(base + path, { method }), env, 'user-1')
  const image = await get('/data/media/example.png')
  assert.equal(image.status, 200)
  assert.equal(image.headers.get('content-type'), 'image/png')
  assert.match(image.headers.get('cache-control'), /private, no-store/)
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png)
  assert.equal((await get('/data/sources/Documents/example.pdf')).headers.get('content-type'), 'application/pdf')
  assert.equal((await get('/data/sources/Documents/example%2Epdf')).status, 200)
  assert.equal((await get('/data/media/missing.png')).status, 404)
  assert.equal((await get('/data/media/example.png', 'POST')).status, 405)
  assert.equal((await get('/data/../worker.js')).status, 404)
  assert.equal((await get('/data/%2e%2e/secret')).status, 404)
  assert.equal((await serve(new Request(base + '/data/media/example.png'), env, null)).status, 403)
  assert.equal((await worker.fetch(new Request(base + '/data/media/example.png'), env)).status, 403)
})

test('PUBLIC_DEMO opens the demo without Access and keeps it read-only', async () => {
  const f = fixture()
  assert.equal((await worker.fetch(new Request(base + '/api/archive'), f.env)).status, 403)
  const env = { ...f.env, PUBLIC_DEMO: 'true' }
  const demo = await worker.fetch(new Request(base + '/api/archive'), env)
  assert.equal(demo.status, 200)
  const data = await demo.json()
  assert.deepEqual(data.people, sample.people)
  assert.equal(data.readOnly, true)
  assert.equal((await worker.fetch(new Request(base + '/'), env)).status, 200)
  const headers = { 'x-archive-namespace': data.namespace, origin: base, 'content-type': 'application/json' }
  assert.equal((await worker.fetch(new Request(base + '/api/state', { method: 'PUT', headers, body: JSON.stringify({ rev: 0, data: {} }) }), env)).status, 405)
  assert.equal((await worker.fetch(new Request(base + '/api/media', { method: 'POST', headers: { origin: base, 'content-type': 'image/png' }, body: png }), env)).status, 405)
  assert.equal((await worker.fetch(new Request(base + '/api/state', { headers }), env)).status, 200)
})

test('SHARED_ARCHIVE_ID is the exact owner key, and requests cannot change it', async () => {
  const f = fixture()
  const env = { ...f.env, SHARED_ARCHIVE_ID: ' legacy-owner ' }
  f.sql.prepare('INSERT INTO archive_versions (owner, rev, created, label, body) VALUES (?, ?, ?, ?, ?)')
    .run('legacy-owner', 1, '2020-01-01T00:00:00.000Z', 'Existing edit', '{"people":{}}')
  const digest = createHash('sha256').update('legacy-owner').digest('hex')
  const hash = 'a'.repeat(64)
  await f.env.BUCKET.put('archive/' + digest + '/media/' + hash, png, { httpMetadata: { contentType: 'image/png' } })
  const headers = { 'x-archive-namespace': digest, origin: base, 'content-type': 'application/json', SHARED_ARCHIVE_ID: 'other', 'x-shared-archive-id': 'other' }
  const query = '?SHARED_ARCHIVE_ID=other&owner=other'
  const run = (path, options) => serve(new Request(base + path + query, { headers, ...options }), env, 'account-a')
  assert.equal((await (await run('/api/archive')).json()).namespace, digest)
  assert.deepEqual(await (await run('/api/state')).json(), { rev: 1, data: { people: {} } })
  assert.equal((await run('/api/media/' + hash)).status, 200)
  const body = JSON.stringify({ rev: 1, data: {}, owner: 'other', SHARED_ARCHIVE_ID: 'other' })
  assert.equal((await run('/api/state', { method: 'PUT', body })).status, 200)
  assert.deepEqual(f.sql.prepare('SELECT DISTINCT owner FROM archive_versions').all().map(r => r.owner), ['legacy-owner'])
})

test('PUBLIC_DEMO ignores real storage and SHARED_ARCHIVE_ID on a misconfigured deploy', async () => {
  const f = fixture()
  const kv = kvFixture()
  const hash = 'a'.repeat(64)
  const secret = JSON.stringify({ people: { secret: { name: 'Private Person' } } })
  const image = { contentType: 'image/png' }
  const insert = f.sql.prepare('INSERT INTO archive_versions (owner, rev, created, label, body) VALUES (?, 1, ?, ?, ?)')
  insert.run('family', '2020-01-01T00:00:00.000Z', 'Private edit', secret)
  for (const [key, value] of [['archive/base', secret], ['files/x', png],
    ...['family', 'public-demo'].map(owner => ['archive/' + createHash('sha256').update(owner).digest('hex') + '/media/' + hash, png])]) {
    await kv.put(key, value, { metadata: image })
    await f.env.BUCKET.put(key, new TextEncoder().encode(value), { httpMetadata: image })
  }
  const namespace = createHash('sha256').update('public-demo').digest('hex')
  const headers = { 'x-archive-namespace': namespace, origin: base, 'content-type': 'application/json' }
  for (const storage of [{ KV_BUCKET: kv }, { BUCKET: f.env.BUCKET }, { KV_BUCKET: kv, BUCKET: f.env.BUCKET }]) {
    const env = { DB: f.env.DB, ...storage, SHARED_ARCHIVE_ID: 'family', PUBLIC_DEMO: 'true' }
    const run = (path, method = 'GET') => worker.fetch(new Request(base + path, { method, headers }), env)
    assert.deepEqual(await (await run('/api/archive')).json(), { ...sample, namespace, attachments: false, readOnly: true })
    assert.deepEqual(await (await run('/api/state')).json(), { rev: 0, data: {} })
    assert.deepEqual(await (await run('/api/history')).json(), { versions: [] })
    assert.equal((await run('/data/x')).status, 404)
    assert.equal((await run('/api/media/' + hash)).status, 404)
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      for (const path of ['/', '/api/archive', '/api/state', '/api/history', '/api/media', '/api/media/' + hash, '/api/unknown', '/data/x', '/icon.svg', '/unknown']) {
        assert.equal((await run(path, method)).status, 405, method + ' ' + path)
      }
    }
  }
})

test('Encoded traversal and invalid keys never reach storage', async () => {
  const read = []
  const env = { BUCKET: { async get(key) { read.push(key); return null } } }
  for (const path of ['..%2farchive%2fbase', '%2e%2e%2farchive%2fbase', '%2e%2e/archive/base', 'a/%2e%2e%2f%2e%2e%2farchive/base',
    '..%5carchive%5cbase', 'a%00b', '%zz', '%2farchive/base', 'a//b', '', 'é'.repeat(254)]) {
    assert.equal((await serve(new Request(base + '/data/' + path), env, 'user-1')).status, 404, path)
  }
  assert.deepEqual(read, [])
  // Double encoding is decoded once, so it stays a literal name under files/.
  await serve(new Request(base + '/data/%252e%252e%252farchive'), env, 'user-1')
  assert.deepEqual(read, ['files/%2e%2e%2farchive'])
})

test('With sampleData off, a missing base tree is empty instead of fictional', async () => {
  const archive = await loadArchive({}, false)
  assert.deepEqual([archive.people, archive.relationships, archive.library], [{}, [], []])
  assert.deepEqual(await loadArchive({ PUBLIC_DEMO: 'true' }, false), sample)
})

test('The KV upload script skips symlinks and refuses names the Worker cannot serve', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'kv-upload-'))
  const files = join(dir, 'files')
  mkdirSync(files)
  mkdirSync(join(dir, 'outside'))
  writeFileSync(join(dir, 'archive.json'), '{"people":{}}')
  writeFileSync(join(dir, 'outside', 'secret.txt'), 'secret')
  writeFileSync(join(files, 'ok #1%.txt'), 'ok')
  symlinkSync(join(dir, 'outside', 'secret.txt'), join(files, 'link.txt'))
  symlinkSync(join(dir, 'outside'), join(files, 'linked'))
  const out = join(dir, 'plan')
  const run = () => spawnSync(process.execPath, ['scripts/upload-archive-kv.mjs', '--archive', join(dir, 'archive.json'), '--files', files, '--config', 'wrangler.example.jsonc', '--out', out], { encoding: 'utf8' })
  assert.equal(run().status, 0)
  assert.deepEqual(JSON.parse(readFileSync(join(out, 'files.json'), 'utf8')).map(f => f.key), ['files/ok #1%.txt'])
  writeFileSync(join(files, 'bad\\name.txt'), 'bad')
  const refused = run()
  assert.notEqual(refused.status, 0)
  assert.match(refused.stderr, /cannot be served/)
})

test('The KV upload script rewrites paths and plans the upload without contacting Cloudflare', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kv-upload-'))
  const archive = join(dir, 'archive.json')
  writeFileSync(archive, JSON.stringify({
    people: { a: { name: "O'Example" } },
    pictures: { P1: './media/p1.png', P2: '/data/media/p2.png', P3: 'sources\\scan.png' },
    manifest: [{ id: 'P1', file: 'sources/Documents/missing.pdf' }],
    library: [{ id: 'P1', url: 'https://example.test/sources/remote.pdf' }],
  }))
  mkdirSync(join(dir, 'files', 'media'), { recursive: true })
  mkdirSync(join(dir, 'files', 'sources'), { recursive: true })
  writeFileSync(join(dir, 'files', 'media', 'p1.png'), png)
  writeFileSync(join(dir, 'files', 'media', 'p2.png'), png)
  writeFileSync(join(dir, 'files', 'sources', 'scan.png'), png)
  const out = join(dir, 'plan')
  const run = spawnSync(process.execPath, ['scripts/upload-archive-kv.mjs', '--archive', archive, '--files', join(dir, 'files'), '--config', 'wrangler.example.jsonc', '--out', out], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  assert.match(run.stdout, /Dry run/)
  assert.match(run.stdout, /sources\/Documents\/missing\.pdf/)
  const written = JSON.parse(readFileSync(join(out, 'archive.base.json'), 'utf8'))
  assert.deepEqual(written.pictures, { P1: 'media/p1.png', P2: 'media/p2.png', P3: 'sources/scan.png' })
  assert.equal(written.library[0].url, 'https://example.test/sources/remote.pdf')
  const planned = JSON.parse(readFileSync(join(out, 'files.json'), 'utf8'))
  assert.deepEqual(planned.map(f => f.key).sort(), ['files/media/p1.png', 'files/media/p2.png', 'files/sources/scan.png'])
})
