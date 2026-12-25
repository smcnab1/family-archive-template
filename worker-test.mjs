import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import worker from './worker.js'
import { fixture } from './test-storage.mjs'

test('The assembled Worker verifies Access and guards page, assets and storage', async () => {
  const url = 'https://archive.example.test'
  const email = 'relative@example.test'
  const issuer = 'https://test-team.cloudflareaccess.com'
  const audience = 'fixture-audience'
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const otherKey = (await generateKeyPair('RS256')).privateKey
  const publicJwk = await exportJWK(publicKey)
  const originalFetch = globalThis.fetch
  globalThis.fetch = async input => {
    assert.equal(String(input), issuer + '/cdn-cgi/access/certs')
    return Response.json({ keys: [{ ...publicJwk, kid: 'fixture-key', alg: 'RS256', use: 'sig' }] })
  }
  const sign = ({ address = email, subject = 'test-user', iss = issuer, aud = audience, exp = '5m', key = privateKey } = {}) =>
    new SignJWT({ email: address }).setProtectedHeader({ alg: 'RS256', kid: 'fixture-key' })
      .setSubject(subject).setIssuer(iss).setAudience(aud).setExpirationTime(exp).sign(key)
  const env = {
    ...fixture().env, ACCESS_TEAM_DOMAIN: issuer, ACCESS_AUD: audience,
    ACCESS_ALLOWED_EMAILS: ' another@example.test, RELATIVE@EXAMPLE.TEST ',
        ASSETS: { fetch: async req => new Response(readFileSync('dist/client' + new URL(req.url).pathname)) },
  }
  const run = (path, token, options = {}, bindings = env) => {
    const headers = new Headers(options.headers)
    if (token) headers.set('cf-access-jwt-assertion', token)
    return worker.fetch(new Request(url + path, { ...options, headers }), bindings)
  }
  try {
    for (const path of ['/', '/icon.svg', '/manifest.webmanifest', '/api/archive', '/api/state', '/api/history', '/api/media/' + 'a'.repeat(64), '/data/x', '/unknown']) {
      for (const PUBLIC_DEMO of [undefined, '', 'false', false]) {
        assert.equal((await run(path, null, {}, { ...env, PUBLIC_DEMO })).status, 403)
      }
    }
    for (const invalid of ['broken', await sign({ address:'other@example.test' }), await sign({ subject:'' }),
      await sign({ key:otherKey }), await sign({ aud:'different-app' }), await sign({ iss:'https://other.cloudflareaccess.com' }),
      await sign({ exp:1 })]) {
      assert.equal((await run('/', invalid)).status, 403)
    }
    const token = await sign()
    assert.equal((await run('/', token, {}, { ...env, ACCESS_ALLOWED_EMAILS:'' })).status, 403)
    const response = await run('/', token)
    const html = await response.text()
    const code = html.split('<script id="code">')[1].split('</script>')[0]
    assert.match(response.headers.get('Cache-Control'), /private, no-store/)
    assert.ok(response.headers.get('Content-Security-Policy').includes(createHash('sha256').update(code).digest('base64')))
    const config = JSON.parse(readFileSync('family.config.json'))
    const title = config.siteTitle.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
      .replaceAll('"','&quot;').replaceAll("'",'&#x27;')
    assert.ok(html.includes('<title>' + title + '</title>'))
    new Function(code)
    const { namespace, attachments, readOnly, ...archive } = await (await run('/api/archive', token)).json()
    assert.equal(readOnly, false)
    if (config.features.sampleData) assert.deepEqual(archive, JSON.parse(readFileSync('sample-data/archive.json')))
    else assert.deepEqual([archive.people, archive.relationships, archive.library], [{}, [], []])
    assert.equal(attachments, true)
    assert.equal((await run('/data/archive.json', token)).status, 404)
    for (const path of ['/icon.svg', '/manifest.webmanifest']) {
      const asset = await run(path, token)
      assert.equal(asset.status, 200)
      assert.match(asset.headers.get('Cache-Control'), /private, no-store/)
    }
    const headers = { 'x-archive-namespace': namespace, origin:url, 'Content-Type':'application/json' }
    const put = { method:'PUT', headers, body:JSON.stringify({rev:0,data:{people:{}}}) }
    assert.equal((await run('/api/state', await sign({ subject:'other-user' }), { ...put, headers: { ...headers, 'x-archive-namespace': 'wrong' } })).status, 403)
    assert.equal((await run('/api/state', token, { ...put, headers: { ...headers, 'x-archive-namespace': 'wrong' } })).status, 403)
    assert.equal((await run('/api/state', token, put)).status, 200)
    assert.deepEqual(await (await run('/api/state', token, { headers })).json(), {rev:1,data:{people:{}}})
    assert.equal((await run('/api/state', await sign({ subject:'other-user' }), { headers })).status, 403)
  } finally {
    globalThis.fetch = originalFetch
  }
})
