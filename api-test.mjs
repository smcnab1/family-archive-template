import {fixture} from './test-storage.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
const alternate = {identity:'other-fixture-owner'}
test('The API rejects calls without a verified identity', async () => {
  const {call} = fixture()
  for (const path of ['/api/state','/api/state?rev=1','/api/history','/api/media/'+'1'.repeat(64),'/api/media']) {
    const result=await call(path,'GET',undefined,{identity:null})
    assert.equal(result.status,403)
    assert.match(result.headers.get('cache-control'),/private, no-store/)
    assert.equal(result.headers.has('access-control-allow-origin'),false)
  }
})
test('Cross-site request forgery and unexpected methods rejected', async () => {
  const {call,write,read} = fixture()
  for(const extra of [{origin:null},{origin:'null'},{origin:'https://other.example.test'},{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'}]) {
    assert.equal((await write(0,{},extra)).status,403)
  }
  assert.equal((await call('/api/history','DELETE')).status,405)
  assert.equal((await call('/api/state','POST')).status,405)
  assert.equal((await call('/api/admin')).status,404)
  assert.deepEqual(await read(),{rev:0,data:{}})
})
test('Independent devices, conflicting saves, restore and immutable history', async () => {
  const {read,write,call} = fixture()
  const [a,b] = await Promise.all([read(),read()])
  const [first,second] = await Promise.all([write(a.rev,{notes:'A'}),write(b.rev,{notes:'B'})])
  assert.deepEqual([first.status,second.status].sort(),[200,409])
  const saved = await read()
  assert.equal(saved.rev,1)
  assert.deepEqual(await read('?head=1'),{rev:1})
  assert.equal((await write(2,{})).status,409)
  assert.equal((await write(1,{notes:'C'})).status,200)
  assert.deepEqual(await read('?rev=1'),saved)
  assert.deepEqual(await read('?rev=0'),a)
  assert.equal((await write(2,saved.data)).status,200)
  assert.deepEqual(await read(),{rev:3,data:saved.data})
  assert.deepEqual(await read('?rev=2'),{rev:2,data:{notes:'C'}})
  assert.deepEqual(await read('',alternate),a)
  assert.deepEqual(await (await call('/api/history','GET',undefined,alternate)).json(),{versions:[]})
  assert.equal((await call('/api/state?rev=99')).status,404)
  assert.equal((await call('/api/state?rev=-1')).status,400)
  assert.equal((await call('/api/history?before=999xx')).status,400)
  for(let i=3;i<108;i++) assert.equal((await write(i,{notes:i})).status,200)
  const history = await (await call('/api/history')).json()
  assert.equal(history.versions.length,100)
  assert.equal(history.versions.at(-1).rev,9)
  assert.deepEqual(Object.keys(history.versions[0]).sort(),['label','rev','time'])
  assert.equal((await (await call('/api/history?before=9')).json()).versions.length,8)
})
test('Documents, content addressing, owner separation, type and size checks',async () => {
  const {media,call,objects} = fixture()
  for (const [body,mime] of [[png,'image/png'],[Buffer.from('%PDF-1.7\n%%EOF'),'application/pdf'],[Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(20)]),'image/jpeg'],[Buffer.from('RIFF    WEBPVP8 '),'image/webp']]) {
    const put=await media(body,mime)
    assert.equal(put.status,201)
    const {url}=await put.json()
    assert.match(url,/^\/api\/media\/[a-f0-9]{64}$/)
    assert.equal((await (await media(body,mime)).json()).url,url)
    const read=await call(url)
    assert.equal(read.status,200)
    assert.equal(read.headers.get('content-type'),mime)
    assert.equal(read.headers.get('x-content-type-options'),'nosniff')
    assert.deepEqual(Buffer.from(await read.arrayBuffer()),body)
    assert.equal((await call(url,'GET',undefined,alternate)).status,404)
    assert.equal((await call(url,'POST')).status,405)
  }
  assert.equal(objects.size,4)
  assert.equal((await media('not a picture')).status,415)
  assert.equal((await media(png,'image/jpeg')).status,415)
  assert.equal((await media('<svg>abc</svg>','image/svg+xml')).status,415)
  assert.equal((await media(new Uint8Array(12*1024*1024+1))).status,413)
})
test('Large snapshot round-trip, object race, failed write and corrupt backup fail closed', async () => {
  const {read,write,objects,env,call} = fixture()
  const data={notes:'ö'.repeat(1250000)}
  assert.equal((await write(0,data)).status,200)
  assert.equal(objects.size,1)
  assert.equal((await read()).data.notes.length,data.notes.length)
  const race = await Promise.all([write(1,{...data,x:1}),write(1,{...data,x:2})])
  assert.deepEqual(race.map(x=>x.status).sort(),[200,409])
  assert.equal((await read()).rev,2)
  env.BUCKET.put=async()=>{throw new Error('storage detail')}
  const fail=await write(2,data)
  assert.equal(fail.status,503)
  assert.doesNotMatch(await fail.text(),/storage detail/)
  assert.equal((await read('?head=1')).rev,2)
  for(const obj of objects.values()) obj.body[0]=0
  assert.equal((await call('/api/state')).status,503)
  objects.clear()
  assert.equal((await call('/api/state')).status,503)
})
test('Unsafe JSON, malformed writes and schema failures cannot replace data', async () => {
  const {call,write,read,env} = fixture()
  assert.equal((await write(0,{}, {'content-type':'text/plain'})).status,415)
  assert.equal((await call('/api/state','PUT','bad')).status,400)
  for(const body of ['{"rev":0,"data":{"__proto__":{}}}','{"rev":0,"data":{"x":1e999}}','{"rev":0,"data":[]}','{"rev":0,"data":null}','{"rev":"0","data":{}}']) {
    assert.equal((await call('/api/state','PUT',body)).status,422)
  }
  assert.equal((await write(0,{x:'x'.repeat(8*1024*1024)})).status,413)
  assert.deepEqual(await read(),{rev:0,data:{}})
  delete env.BUCKET
  assert.equal((await call('/api/media')).status,404)
  assert.equal((await write(0,{x:'x'.repeat(1024*1024)})).status,413)
  assert.deepEqual(await read(),{rev:0,data:{}})
  delete env.DB
  assert.equal((await call('/api/state')).status,503)
})
