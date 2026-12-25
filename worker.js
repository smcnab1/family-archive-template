import { accessIdentity } from './access.js'
import { api, methodError, missing, privateHeaders, problem, reply, sha256 } from './api.js'
import { page, sampleData, scriptHash } from './dist/site.js'
import { archiveOwner, isPublicDemo, loadArchive, serveFile, withStorage } from './storage.js'

export async function serve(request, env, user) {
  if (!user) return problem(403, 'Sign in with an allowed Cloudflare Access account.')
  env = withStorage(env)
  const owner = archiveOwner(env, user)
  const readOnly = isPublicDemo(env)
  if (readOnly && !['GET', 'HEAD'].includes(request.method)) return problem(405, 'The public demo is read-only.')
  const { pathname } = new URL(request.url)
  if (pathname === '/api/archive') {
    if (request.method !== 'GET') return methodError()
    const namespace = await sha256(new TextEncoder().encode(owner))
    try {
      const archive = await loadArchive(env, sampleData)
      return reply({ ...archive, namespace, attachments: Boolean(env.BUCKET), readOnly })
    } catch {
      return problem(503, 'Archive storage unavailable. Keep a local copy and retry.')
    }
  }
  if (pathname.startsWith('/api/')) {
    if (!(request.method === 'GET' && pathname.startsWith('/api/media/'))) {
      const namespace = await sha256(new TextEncoder().encode(owner))
      if (namespace !== request.headers.get('x-archive-namespace')) return problem(403, 'Reopen the archive after signing in.')
    }
    return api(request, env, owner)
  }
  if (pathname.startsWith('/data/')) return serveFile(request, env, privateHeaders, missing, methodError)
  if (!['GET', 'HEAD'].includes(request.method)) return methodError()
  if (pathname === '/' || pathname === '/index.html') {
    return new Response(request.method === 'HEAD' ? null : page, { headers: {
      ...privateHeaders,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': `default-src 'none'; img-src 'self' data: blob:; connect-src 'self' data:; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; manifest-src 'self'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'`,
    } })
  }
  if (env.ASSETS && ['/icon.svg', '/manifest.webmanifest'].includes(pathname)) {
    const asset = await env.ASSETS.fetch(request)
    const headers = new Headers(asset.headers)
    for (const [name, value] of Object.entries(privateHeaders)) headers.set(name, value)
    return new Response(asset.body, { status: asset.status, headers })
  }
  return missing()
}

export default {
  async fetch(request, env) {
    // A public demo has no Access. It only ever holds demo data.
    if (isPublicDemo(env)) return serve(request, env, 'public-demo')
    return serve(request, env, await accessIdentity(request, env))
  },
}
