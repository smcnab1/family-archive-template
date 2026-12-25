// Runtime archive storage: the base tree and archive files live in KV (or an R2 bucket bound as BUCKET).
import sample from './sample-data/archive.json' with { type: 'json' }

export const BASE_KEY = 'archive/base'

// KV speaks a slightly different API from R2. Wrap it so the rest of the Worker sees one shape.
export function kvStore(kv) {
  return {
    async get(key) {
      const { value, metadata } = await kv.getWithMetadata(key, { type: 'arrayBuffer' })
      if (value === null) return null
      return { body: value, httpMetadata: metadata || {}, async arrayBuffer() { return value } }
    },
    async put(key, data, opts) {
      let body = data
      if (data instanceof ReadableStream) body = await new Response(data).arrayBuffer()
      else if (typeof Blob !== 'undefined' && data instanceof Blob) body = await data.arrayBuffer()
      await kv.put(key, body, { metadata: opts?.httpMetadata || {} })
      return { key }
    },
  }
}

export function withStorage(env) {
  // A public demo must never read stored files, even if a real bucket is bound by mistake.
  if (isPublicDemo(env)) return { ...env, BUCKET: null, KV_BUCKET: null }
  if (!env.KV_BUCKET) return env
  return new Proxy(env, { get: (target, prop) => prop === 'BUCKET' ? kvStore(target.KV_BUCKET) : Reflect.get(target, prop) })
}

export const isPublicDemo = env => String(env.PUBLIC_DEMO).toLowerCase() === 'true'

// With SHARED_ARCHIVE_ID set, every allowed account reads and edits the same archive.
// Without it, each signed-in account keeps its own edits, as before.
// The ID is used unchanged so existing rows and media keep their keys. Account IDs start with https://.
export function archiveOwner(env, user) {
  if (isPublicDemo(env)) return 'public-demo'
  return env.SHARED_ARCHIVE_ID?.trim() || user
}

const empty = { people: {}, relationships: [], library: [], related: {}, transcriptions: {}, branches: [], townRefs: {}, placeNotes: {}, logbook: [] }

// The base tree: KV key archive/base when present, otherwise the fictional sample, or an empty tree with sampleData off.
export async function loadArchive(env, sampleData = true) {
  if (isPublicDemo(env)) return sample
  const object = env.BUCKET ? await env.BUCKET.get(BASE_KEY) : null
  if (!object) return sampleData ? sample : empty
  const data = JSON.parse(await new Response(object.body).text())
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Archive base is not an object.')
  return data
}

const fileTypes = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8',
}

export function fileKey(pathname) {
  let path
  try { path = decodeURIComponent(pathname.slice('/data/'.length)) } catch { return null }
  if (!path || path.includes('\\') || path.includes('\0')) return null
  const parts = path.split('/')
  if (parts.some(part => !part || part === '.' || part === '..')) return null
  const key = 'files/' + path
  // KV rejects keys over 512 bytes.
  return new TextEncoder().encode(key).length > 512 ? null : key
}

// GET /data/<path> serves a stored source or image from files/<path>.
export async function serveFile(request, env, headers, missing, methodError) {
  if (!['GET', 'HEAD'].includes(request.method)) return methodError()
  const key = fileKey(new URL(request.url).pathname)
  if (!key || !env.BUCKET) return missing()
  const object = await env.BUCKET.get(key)
  if (!object) return missing()
  const extension = key.split('.').pop().toLowerCase()
  const type = object.httpMetadata?.contentType || fileTypes[extension] || 'application/octet-stream'
  return new Response(request.method === 'HEAD' ? null : object.body, { headers: {
    ...headers,
    'Content-Type': type,
    'Content-Disposition': type === 'application/pdf' ? 'inline; filename="archive.pdf"' : 'inline',
  } })
}
