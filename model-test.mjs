// Node VM exercises application and API together without network or live writes.
import {fixture} from './test-storage.mjs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const model=readFileSync(new URL('./app/model.js',import.meta.url),'utf8')
const archive=JSON.parse(readFileSync(new URL('./sample-data/archive.json',import.meta.url),'utf8'))
function browser(backing, local = new Map(), identity = 'fixture-owner') {
  let online = true
  const env={
    navigator:{onLine:true},
    window:{addEventListener(){}},
    document:{hidden:false,getElementById:id=>id==='offline'?null:{classList:{toggle(){}}},addEventListener(){}},
    render(){},openView(){},icon(){},tell(){},setTimeout(){},setInterval(){},clearTimeout(){},structuredClone,console,Blob,Headers,
    async fetch(url,opts={}) {
      if(!online)throw Error('Offline')
      if(url==='/api/archive')return Response.json({...archive,namespace:identity,attachments:true})
      return backing.call(url,opts.method||'GET',opts.body,{...Object.fromEntries(new Headers(opts.headers||{})),identity})
    },
    async disk(key,value) {
      if(value === undefined)return structuredClone(local.get(key))
      if(value === null)local.delete(key)
      else local.set(key,structuredClone(value))
    },
  }
  const app=runInNewContext(model+`
    storage=disk;
    ;({start,flush,sync,change,apply,compose,
        state:()=>copy(state),rev:()=>revision,conflict:()=>conflict,dirty:()=>dirty,settled:()=>chain,
        getStatus:()=>statusText,profile:(id)=>people[id],set:(id,values)=>change({...state,people:{...state.people,[id]:{...state.people[id],...values}}},'Edit')})
  `,env)
  app.connect=()=>{online=true;env.navigator.onLine=true}
  app.disconnect=()=>{online=false;env.navigator.onLine=false}
  return app
}
test('Cross-device save, poll, merge, conflict and browser reset via model.js',async()=>{
  const back=fixture(), a=browser(back), b=browser(back)
  await Promise.all([a.start(),b.start()])
  a.set('s',{notes:'Test A'});await a.flush()
  assert.equal(a.rev(),1)
  await b.sync()
  assert.equal(b.profile('s').notes,'Test A')
  a.set('s',{story:'Test story'});b.set('s',{notes:'Test B'})
  await a.flush();await b.flush()
  assert.equal(b.conflict(),null)
  assert.equal(b.dirty(),true)
  await b.flush();assert.equal(b.rev(),3)
  await a.sync();assert.equal(a.profile('s').notes,'Test B')
  assert.equal(a.profile('s').story,'Test story')
  a.set('s',{notes:'Notes A'});b.set('s',{notes:'Notes B'})
  await a.flush();await b.flush()
  assert.equal(b.getStatus(),'Resolve')
  assert.equal(b.profile('s').notes,'Notes B')
  assert.equal(b.conflict().remote.data.people.s.notes,'Notes A')
  const refreshed=browser(back);await refreshed.start();assert.equal(refreshed.profile('s').notes,'Notes A')
})
test('Offline write recovers after restart when account returns',async()=>{
  const backing = fixture(),local=new Map(),a=browser(backing,local)
  await a.start();a.disconnect();a.set('a',{notes:'In flight'})
  await a.flush();await a.settled();assert.equal(a.dirty(),true);assert.equal(local.size,1)
  const other=browser(backing,local,'other-fixture-owner')
  await other.start()
  assert.equal(other.profile('a').notes,undefined)
  assert.equal(local.size,1)
  const b=browser(backing,local)
  await b.start();await b.settled()
  assert.equal(b.profile('a').notes,'In flight')
  assert.equal(b.dirty(),false)
  assert.equal((await backing.read()).data.people.a.notes,'In flight')
  assert.equal(local.size,0)
})
test('Conflicting relations cannot auto-merge into a parent cycle',async()=>{
  const backing=fixture(),a=browser(backing),b=browser(backing)
  await a.start();await b.start()
  for(const app of [a,b]) {
    assert.throws(()=>app.set('s',{parents:['s',null]}))
    assert.throws(()=>app.set('s',{parents:['xyzzzzzz',null]}))
    assert.throws(()=>app.set('s',{parents:['g','g']}))
  }
  a.set('g',{parents:['reed',null]});b.set('reed',{parents:['g',null]})
  await a.flush();await b.flush()
  assert.ok(b.conflict())
  assert.equal((await backing.read()).rev,1)
})
