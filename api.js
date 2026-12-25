export const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, noarchive',
  'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox",
}
export const reply = (value, status = 200) => Response.json(value, { status, headers: privateHeaders })
export const problem = (status, error) => reply({ error }, status)
export const missing = () => problem(404, 'No such item.')
export const methodError = () => problem(405, 'Method not allowed.')
const unavailable = () => problem(503, 'Archive storage unavailable. Keep a local copy and retry.')
const encoder = new TextEncoder()
const mediaLimit = 12 * 1024 * 1024
const snapshotLimit = 8 * 1024 * 1024

export async function sha256(bytes) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, n => n.toString(16).padStart(2, '0')).join('')
}

// Bound chunked requests too. Never parse a body before the access checks.
async function bounded(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) return null
  if (!request.body) return new Uint8Array()
  const reader = request.body.getReader()
  let count = 0
  const chunks = []
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    count += value.length
    if (count > limit) { await reader.cancel(); return null }
    chunks.push(value)
  }
  const out = new Uint8Array(count)
  let start = 0
  for (const chunk of chunks) { out.set(chunk, start); start += chunk.length }
  return out
}

function mediaType(bytes) {
  const starts = (...prefix) => prefix.every((v,i) => bytes[i] === v)
  if (bytes.length < 12) return null
  if (starts(255,216,255)) return 'image/jpeg'
  if (starts(137,80,78,71,13,10,26,10)) return 'image/png'
  if (starts(82,73,70,70) && String.fromCharCode(...bytes.subarray(8,12)) === 'WEBP') return 'image/webp'
  if (starts(37,80,68,70,45)) return 'application/pdf'
  return null
}

function safeTree(value, depth = 0) {
  if (depth > 35 || (typeof value === 'number' && !Number.isFinite(value))) return false
  if (value == null || typeof value !== 'object') return true
  if (Array.isArray(value)) return value.length <= 100000 && value.every(v => safeTree(v, depth + 1))
  return Object.keys(value).every(k => !['__proto__','prototype','constructor'].includes(k) && safeTree(value[k], depth + 1))
}

async function archiveMedia(request, env, user, hash, mime) {
  const prefix = 'archive/' + await sha256(encoder.encode(user)) + '/media/'
  if (hash) {
    if (request.method !== 'GET') return methodError()
    const object = await env.BUCKET.get(prefix + hash)
    if (!object) return missing()
    const type = object.httpMetadata?.contentType
    if (!['image/jpeg','image/png','image/webp','application/pdf'].includes(type)) return unavailable()
    return new Response(object.body, {headers: {
      ...privateHeaders,
      'Content-Type': type,
      'Content-Disposition': type === 'application/pdf' ? 'attachment; filename="archive.pdf"' : 'inline',
    }})
  }
  if (request.method !== 'POST') return methodError()
  const data = await bounded(request, mediaLimit)
  if (!data) return problem(413, 'Please choose a file of 12 MiB or smaller.')
  if (!mime || mime !== mediaType(data)) return problem(415, 'Choose a JPEG, PNG, WebP or PDF.')
  const key = await sha256(data)
  if (!await env.BUCKET.put(prefix + key, data, { httpMetadata: { contentType: mime } })) return unavailable()
  return reply({url: '/api/media/' + key}, 201)
}

const revisionNumber = v => Number.isSafeInteger(v) && v >= 0 && v < Number.MAX_SAFE_INTEGER
async function currentRevision(db, user) {
  const row = await db.prepare('SELECT MAX(rev) AS rev FROM archive_versions WHERE owner = ?').bind(user).first()
  return row?.rev ?? 0
}

async function readArchive(db, bucket, user, search) {
  if (search.get('head') === '1') return reply({rev: await currentRevision(db, user)})
  const exact = search.get('rev')
  if (exact !== null && (!/^\d+$/.test(exact) || !revisionNumber(+exact))) return problem(400,'Invalid revision.')
  if (exact === '0') return reply({rev:0, data:{}})
  const row = await (exact === null
    ? db.prepare('SELECT rev, body FROM archive_versions WHERE owner = ? ORDER BY rev DESC LIMIT 1').bind(user)
    : db.prepare('SELECT rev, body FROM archive_versions WHERE owner = ? AND rev = ?').bind(user, +exact)
  ).first()
  if (!row) return exact === null ? reply({rev:0,data:{}}) : missing()
  let text = row.body
  if (text.startsWith('r2:')) {
    const hash = text.slice(3)
    if (!/^[a-f0-9]{64}$/.test(hash)) return unavailable()
    const blob = await bucket.get('archive/' + await sha256(encoder.encode(user)) + '/state/' + hash)
    if (!blob) return unavailable()
    const bytes = await blob.arrayBuffer()
    if (await sha256(bytes) !== hash) return unavailable()
    text = new TextDecoder().decode(bytes)
  }
  return reply({rev: row.rev, data: JSON.parse(text)})
}

async function commit(request, db, bucket, user, mime) {
  if (mime !== 'application/json') return problem(415,'Send JSON.')
  const bytes = await bounded(request, snapshotLimit + 4096)
  if (!bytes) return problem(413,'Archive changes exceed 8 MiB. Store photographs separately.')
  let record
  try {
    record = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes))
  } catch { return problem(400, 'Invalid JSON.') }
  const {rev, data, label} = record || {}
  if (!revisionNumber(rev) || !data || Array.isArray(data) || typeof data !== 'object' || !safeTree(data)) {
    return problem(422, 'Invalid revision or archive data.')
  }
  const text = JSON.stringify(data)
  const content = encoder.encode(text)
  if (content.length > snapshotLimit) return problem(413,'Archive changes exceed 8 MiB. Store photographs separately.')
  const conflict = async () => reply({error:'A newer version is available.',rev:await currentRevision(db,user)},409)
  let body = text
  if (content.length > 1024 * 1024) {
    if (!bucket) return problem(413, 'D1-only revisions are limited to 1 MiB.')
    if (rev !== await currentRevision(db,user)) return conflict()
    const hash = await sha256(content)
    const key = 'archive/' + await sha256(encoder.encode(user)) + '/state/' + hash
    // Store the immutable object before making its pointer visible. A stale race
    // may leave an unused object but can never invalidate an earlier snapshot.
    if (!await bucket.put(key, content, {httpMetadata:{contentType:'application/json'}})) return unavailable()
    body = 'r2:' + hash
  }
  const description = typeof label === 'string' ? label.trim().slice(0,120) : ''
  // Single-statement compare-and-swap, including initial creation and restore.
  const result = await db.prepare(`
    INSERT INTO archive_versions (owner, rev, created, label, body)
    SELECT ?, ?, ?, ?, ?
    WHERE ? = COALESCE((SELECT MAX(rev) FROM archive_versions WHERE owner = ?), 0)
    ON CONFLICT(owner, rev) DO NOTHING
  `).bind(user,rev+1,new Date().toISOString(),description || 'Archive edit',body,rev,user).run()
  if (result.meta?.changes !== 1) return conflict()
  return reply({rev: rev+1})
}

export async function api(request, env, user) {
  if (!user) return problem(403,'Sign in to the archive.')
  const {pathname, searchParams, origin} = new URL(request.url)
  const site = request.headers.get('sec-fetch-site')
  const from = request.headers.get('origin')
  if ((site && site !== 'same-origin' && site !== 'none') ||
      (from && from !== origin) || (request.method !== 'GET' && from !== origin)) {
    return problem(403,'Open the archive to make changes.')
  }
  const mime = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  try {
    const media = /^\/api\/media(?:\/([a-f0-9]{64}))?$/.exec(pathname)
    if (media) return env.BUCKET ? await archiveMedia(request, env, user, media[1], mime) : missing()
    if (pathname === '/api/state') {
      if (request.method === 'GET') return await readArchive(env.DB, env.BUCKET, user, searchParams)
      if (request.method === 'PUT') return await commit(request, env.DB, env.BUCKET, user, mime)
      return methodError()
    }
    if (pathname === '/api/history') {
      if (request.method !== 'GET') return methodError()
      const before = searchParams.get('before') ?? String(Number.MAX_SAFE_INTEGER - 1)
      if (!/^\d+$/.test(before) || !revisionNumber(+before)) return problem(400,'Invalid revision.')
      const rows = await env.DB.prepare('SELECT rev, created AS time, label FROM archive_versions WHERE owner = ? AND rev < ? ORDER BY rev DESC LIMIT 100').bind(user,+before).all()
      return reply({versions: rows.results})
    }
    return missing()
  } catch { return unavailable() }
}
