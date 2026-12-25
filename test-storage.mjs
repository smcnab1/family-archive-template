import {api} from './api.js'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync, readdirSync} from 'node:fs'

export function fixture() {
  const sql = new DatabaseSync(':memory:')
  for (const file of readdirSync(new URL('./drizzle/', import.meta.url)).filter(f => f.endsWith('.sql')).sort()) {
    sql.exec(readFileSync(new URL('./drizzle/' + file, import.meta.url), 'utf8'))
  }
  const objects = new Map()
  const env = {
    DB:{ prepare(query) {
      const stmt = sql.prepare(query)
      return { bind(...args) { return {
        async first(){return stmt.get(...args) || null},
        async all(){return {results:stmt.all(...args)}},
        async run(){ return {meta:stmt.run(...args)} },
      } } }
    } },
    BUCKET:{
      async put(key, data, opts) {
        const bytes = new Uint8Array(data).slice()
        const object = {...opts, body:bytes, async arrayBuffer(){return bytes.buffer.slice(0)}}
        objects.set(key,object)
        return object
      },
      async get(key){return objects.get(key) || null},
    },
  }
  const base='https://archive.example.test'
  function call(path,method='GET',body,{identity='fixture-owner',...more}={}) {
    const values = {...(method==='GET'?{}:{origin:base,'content-type':'application/json'}),...more}
    for (const key in values) if (values[key]===null) delete values[key]
    const request = new Request(base + path, {method,body,headers:values})
    return api(request,env,identity)
  }
  const read = async (query='',extra={}) => (await call('/api/state'+query,'GET',undefined,extra)).json()
  const write = (rev,data,extra={}) => call('/api/state','PUT',JSON.stringify({rev,data,label:'test'}),extra)
  const media = (body,mime='image/png') => call('/api/media','POST',body,{'content-type':mime})
  return {call,read,write,media,objects,env,sql}
}
