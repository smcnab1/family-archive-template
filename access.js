import { createRemoteJWKSet, jwtVerify } from 'jose'

const keySets = new Map()

export async function accessIdentity(request, env) {
  const token = request.headers.get('cf-access-jwt-assertion')
  const issuer = env.ACCESS_TEAM_DOMAIN?.trim().replace(/\/$/, '')
  const audience = env.ACCESS_AUD?.trim()
  const allowed = env.ACCESS_ALLOWED_EMAILS?.split(',').map(email => email.trim().toLowerCase()).filter(Boolean)
  if (!token || !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) || !audience || !allowed?.length) return null

  try {
    if (!keySets.has(issuer)) {
      keySets.set(issuer, createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer)))
    }
    const { payload } = await jwtVerify(token, keySets.get(issuer), {
      issuer, audience, algorithms: ['RS256'], requiredClaims: ['exp', 'sub', 'email'],
    })
    if (typeof payload.email !== 'string' || !allowed.includes(payload.email.trim().toLowerCase())) return null
    if (typeof payload.sub !== 'string' || !payload.sub.trim()) return null
    return issuer + '/' + payload.sub
  } catch {
    return null
  }
}
