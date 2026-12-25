// Runs the built page script against the real Worker, with a stub DOM that records HTML.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createContext, runInContext } from 'node:vm'
import { page } from './dist/site.js'
import { fixture } from './test-storage.mjs'
import worker, { serve } from './worker.js'

const code = page.match(/<script id="code">([\s\S]*)<\/script>/)[1]
const base = 'https://archive.example.test'

async function open(demo, { search = '', sides = true } = {}) {
  const env = { ...fixture().env, ...(demo && { PUBLIC_DEMO: 'true' }) }
  const log = { writes: [], disk: 0 }
  const nodes = {}
  const listeners = {}
  const element = () => ({
    innerHTML: '', value: '', style: {}, dataset: {}, clientWidth: 1200, clientHeight: 720,
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, setAttribute() {}, focus() {}, remove() {}, insertAdjacentHTML() {}, matches: () => false,
    querySelector: element, querySelectorAll: () => [], getBoundingClientRect: () => ({ top: 0, left: 0 }),
    getContext: () => ({ measureText: s => ({ width: s.length * 7.8 }) }),
    showModal() { this.open = true }, close() { this.open = false },
  })
  const document = {
    hidden: false, documentElement: element(), createElement: element, querySelector: element,
    getElementById: id => nodes[id] ??= element(),
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn) },
  }
  const location = new URL(base + '/' + search)
  const history = { replaceState: (state, title, url) => { location.href = String(url) } }
  const context = createContext({
    location, history, URL, URLSearchParams,
    document, console, structuredClone, Blob, Headers, performance, crypto,
    window: { addEventListener() {}, matchMedia: () => ({ matches: true }) },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    ResizeObserver: class { observe() {} disconnect() {} },
    localStorage: { getItem: () => null, setItem() {} },
    indexedDB: { open() { log.disk++; throw Error('No local database') } },
    requestAnimationFrame() {}, cancelAnimationFrame() {}, setTimeout() {}, clearTimeout() {}, setInterval() {},
    async fetch(url, { method = 'GET', headers, body } = {}) {
      if (method !== 'GET') log.writes.push(method + ' ' + url)
      const request = new Request(base + url, { method, headers, body })
      if (method !== 'GET') request.headers.set('Origin', base)
      return demo ? worker.fetch(request, env) : serve(request, env, 'user-1')
    },
  })
  const run = source => runInContext(source, context)
  run(sides ? code : code.replace(/^const siteConfig = (.*);\n/, (_, json) => {
    const { sides, ...config } = JSON.parse(json)
    return `const siteConfig = ${JSON.stringify(config)};\n`
  }))
  for (let i = 0; i < 200 && !run('prepared'); i++) await new Promise(done => setTimeout(done, 5))
  assert.equal(run('prepared'), true)
  return { run, log, nodes, listeners, document, location }
}

function views({ run, nodes }) {
  const out = {}
  for (const name of ['Tree', 'People', 'Records', 'Research']) {
    run(`go('${name}')`)
    out[name] = ['nav', 'tools', 'main', 'list', 'regMatches', 'regBody'].map(id => nodes[id]?.innerHTML || '').join('')
  }
  const show = (name, source) => { run('dismiss();' + source); out[name] = nodes.panel.innerHTML }
  for (const tab of ['Overview', 'Family', 'Timeline', 'Evidence']) show('Profile ' + tab, `openView('person','s','${tab}')`)
  show('Record', `openView('doc','SAMPLE1')`)
  for (const type of ['settings', 'legend', 'search', 'trace']) show(type, `openView('${type}')`)
  run('dismiss();people={};chart()')
  out.Empty = nodes.main.innerHTML
  return out
}

const viewing = new Set(['home', 'page', 'settings', 'search', 'person', 'doc', 'tab', 'focus', 'trace', 'showTrace', 'clearTrace', 'chart', 'side',
  'legend', 'close', 'back', 'theme', 'ged', 'view', 'scan', 'photo', 'rCSV', 'rClear', 'rSection'])
const actions = html => [...html.matchAll(/data-act="([^":]+)/g)].map(m => m[1])
const fields = /<form|<textarea|type="file"|id="(flag|memo|notes|status|syncStatus)"|Private notes|Save for review|Saved for review|My additions|Sync now/i

test('The read-only demo renders the banner and no editing controls', async () => {
  const app = await open(true)
  assert.equal(app.nodes.demo.hidden, false)
  const banner = page.match(/<p id="demo" hidden>.*?<\/p>/)[0]
  assert.equal(banner.replace(/<[^>]+>/g, ''), 'Read-only demo. To make your own archive, fork the template on GitHub.')
  assert.match(banner, /href="https:\/\/github\.com\/smcnab1\/family-archive-template" target="_blank" rel="noopener"/)
  for (const [name, html] of Object.entries(views(app))) {
    assert.ok(html.length > 50, name)
    assert.deepEqual(actions(html).filter(a => !viewing.has(a)), [], name)
    assert.doesNotMatch(html, fields, name)
  }
})

test('A normal archive keeps its editing controls and hides the banner', async () => {
  const app = await open(false)
  assert.equal(app.nodes.demo.hidden, true)
  const all = Object.values(views(app)).join('')
  for (const act of ['add', 'addPerson', 'edit', 'connect', 'linkEdit', 'newRecord', 'backup', 'history', 'retry']) assert.ok(actions(all).includes(act), act)
  for (const part of ['id="notes"', 'id="memo"', 'id="flag"', 'type="file"', 'id="status"', 'Saved for review']) assert.ok(all.includes(part), part)
  app.run(`change({...copy(state),people:{s:{notes:'Edited'}}},'Edit')`)
  assert.equal(app.run('people.s.notes'), 'Edited')
})

test('Edit entry points refuse in the read-only demo', async () => {
  const { run, log, nodes, listeners } = await open(true)
  const before = run('JSON.stringify([state,people,records,edges])')
  for (const act of ['add', 'addPerson', 'edit:s', 'editRecord:SAMPLE1', 'newRecord', 'newRecord:s', 'connect:s', 'linkEdit:s:0', 'unlink:0', 'history',
    'resolve', 'backup', 'retry', 'restore:0', 'older:1', 'acceptImport', 'yes', 'keep', 'chooseRemote', 'remote']) {
    await run(`action('${act}')`)
    assert.equal(run('stack.length'), 0, act)
    assert.ok(!nodes.panel.open, act)
  }
  for (const call of [`profileEditor('s')`, `linkEditor('s','0')`, `recordEditor('')`, `removeLink(0)`, `confirmChange('','',()=>{})`]) {
    run(call)
    assert.ok(!nodes.panel.open, call)
  }
  run(`openView('person','s')`)
  nodes.notes = { value: 'Edited' }
  run(`note({target:{id:'notes'}})`)
  run(`change({...copy(state),people:{s:{name:'Edited'}}},'Edit')`)
  run('persist({rev:0,data:{}})')
  await run('chain')
  await run('dirty=true;flush()')
  run('dirty=false')
  assert.equal(await run(`upload({size:1,type:'image/png'})`), '')
  await run(`readImport({name:'a.ged',size:1,text(){throw Error('Import was read')}})`)
  assert.equal(run('JSON.stringify([state,people,records,edges])'), before)
  assert.deepEqual(log, { writes: [], disk: 0 })

  run('dismiss()')
  for (const key of ['/', 'a', 'e', 'n', 's', 'Delete']) {
    listeners.keydown.forEach(fn => fn({ key, target: { matches: () => false }, preventDefault() {} }))
    assert.equal(run('current()?.type'), key === '/' ? 'search' : undefined, key)
    run('dismiss()')
  }
})

const drawn = app => [...app.nodes.main.innerHTML.matchAll(/data-act="person:([^"]+)"/g)].map(m => m[1]).sort()
const everyone = ['a', 'co', 'g', 'ivar', 'lumen', 'reed', 's']

test('The side switch filters the demo tree, renames the page and survives a reload', async () => {
  const app = await open(true)
  assert.equal(app.document.title, 'Example Family Archive')
  assert.deepEqual(drawn(app), everyone)
  const before = app.run('JSON.stringify([state,people,records,edges])')
  await app.run(`action('side:maternal')`)
  assert.deepEqual(drawn(app), ['co', 'ivar', 'reed', 's'])
  assert.match(app.nodes.main.innerHTML, /data-act="side:maternal" aria-pressed="true"/)
  assert.equal(app.location.search, '?side=maternal')
  assert.equal(app.run('JSON.stringify([state,people,records,edges])'), before)

  const again = await open(true, { search: app.location.search })
  assert.equal(again.document.title, 'Sample Family Archive')
  assert.equal(again.nodes.familyName.textContent, 'Sample')
  assert.equal(again.nodes.brand.ariaLabel, 'Sample family tree')
  assert.deepEqual(drawn(again), ['co', 'ivar', 'reed', 's'])
  await again.run(`action('focus:g')`)
  assert.deepEqual(drawn(again), everyone, 'Focusing on someone outside the side returns to Both')
  assert.equal(again.run('chosen'), 'g')
  assert.equal(again.document.title, 'Example Family Archive')
  assert.equal(again.location.search, '')
})

test('Edits made in a side view save the whole archive', async () => {
  const app = await open(false, { search: '?side=paternal' })
  app.run(`change({...copy(state),people:{co:{notes:'Edited'}}},'Edit')`)
  await app.run('flush()')
  assert.deepEqual(app.log.writes, ['PUT /api/state'])
  assert.equal(app.run('dirty'), false)
  const saved = await app.run(`request('/api/state')`)
  assert.equal(saved.data.people.co.notes, 'Edited')
  assert.equal(app.run('Object.keys(people).length'), everyone.length)
})

test('Without sides there is no switch and the names stay as built', async () => {
  const app = await open(true, { search: '?side=maternal', sides: false })
  assert.doesNotMatch(app.nodes.main.innerHTML, /side:|class="float sides"/)
  assert.deepEqual(drawn(app), everyone)
  assert.equal(app.document.title, undefined)
  assert.equal(app.nodes.familyName, undefined)
})

test('Adding a missing father keeps the mother on the maternal side', async () => {
  const app = await open(false)
  app.run(`change({...copy(state),people:{s:{parents:[null,'co']}}},'Edit')`)
  app.run(`var save;submit=fn=>{save=fn};linkEditor('s','Overview')`)
  app.run(`save(new Map([['relative','a'],['type','parent'],['confidence','maybe'],['assessment','Test'],['refs','']]))`)
  assert.equal(app.run('JSON.stringify(people.s.parents)'), '["a","co"]')
})
