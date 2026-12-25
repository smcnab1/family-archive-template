// Runs the built page script against the real Worker, with a stub DOM that records HTML.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createContext, runInContext } from 'node:vm'
import { page } from './dist/site.js'
import { fixture } from './test-storage.mjs'
import worker, { serve } from './worker.js'

const code = page.match(/<script id="code">([\s\S]*)<\/script>/)[1]
const base = 'https://archive.example.test'

async function open(demo, { search = '', sides = true, local = new Map() } = {}) {
  const env = { ...fixture().env, ...(demo && { PUBLIC_DEMO: 'true' }) }
  const log = { writes: [], disk: 0 }
  const nodes = {}
  const listeners = {}
  const element = () => ({
    innerHTML: '', value: '', style: {}, dataset: {}, clientWidth: 1200, clientHeight: 720,
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, setAttribute() {}, focus() {}, remove() {}, insertAdjacentHTML() {}, matches: () => false,
    querySelector: element, querySelectorAll: selector => selector === '.node' ? Array.from({ length: 50 }, element) : [], getBoundingClientRect: () => ({ top: 0, left: 0 }),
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
    localStorage: { getItem: key => local.get(key) ?? null, setItem: (key, value) => { local.set(key, value) } },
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
  for (const name of ['Tree', 'Stories', 'People', 'Records', 'Research']) {
    run(`go('${name}')`)
    out[name] = ['nav', 'tools', 'main', 'storyList', 'list', 'regMatches', 'regBody', 'triageCounts', 'triageList'].map(id => nodes[id]?.innerHTML || '').join('')
  }
  run(`storyAction('story','record-SAMPLE4')`)
  out.Story = nodes.main.innerHTML
  const show = (name, source) => { run('dismiss();' + source); out[name] = nodes.panel.innerHTML }
  for (const tab of ['Overview', 'Family', 'Timeline', 'Evidence']) show('Profile ' + tab, `openView('person','s','${tab}')`)
  show('Record', `openView('doc','SAMPLE1')`)
  for (const type of ['settings', 'legend', 'search', 'trace']) show(type, `openView('${type}')`)
  run('dismiss();people={};chart()')
  out.Empty = nodes.main.innerHTML
  return out
}

const viewing = new Set(['home', 'page', 'settings', 'search', 'person', 'doc', 'tab', 'focus', 'trace', 'showTrace', 'clearTrace', 'chart', 'side',
  'legend', 'rGroup', 'close', 'back', 'theme', 'living', 'ged', 'view', 'scan', 'photo', 'rCSV', 'rClear', 'rSection',
  'story', 'sKind', 'sPlace', 'sClear', 'more', 'pClear', 'rIssue', 'rAllIssues'])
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

// Fictional people covering each way dates can be recorded.
async function openDated(options) {
  const app = await open(false, options)
  app.run(`Object.assign(D.people, Object.fromEntries(Object.entries({
    wren: { name: 'Wren Fiction', dates: 'Private', story: 'Wren collects thimbles.', source: 'Family account' },
    moss: { name: 'Moss Fiction', dates: 'Private', story: 'Moss paints kites.' },
    dell: { name: 'Dell Fiction', dates: 'Private', died: '2001', story: 'Dell kept beehives.' },
    fern: { name: 'Fern Fiction', dates: 'm. 1929', story: 'Fern sold lanterns.' },
    ash: { name: 'Ash Fiction', dates: 'c. 1700', born: '1711', died: '1780' },
  }).map(([id, p]) => [id, { born: '', died: '', place: '', refs: [], parents: [null, null], grade: 'Family', ...p }])))
  apply({ ...empty(), people: { wren: { born: '1987', dates: '', place: 'Lanternfen' } } })`)
  return app
}

// Every view that lists people or their dates.
function dated(app) {
  const out = peopleViews(app)
  for (const id of ['wren', 'moss', 'dell', 'fern', 'ash']) {
    for (const tab of ['Overview', 'Timeline']) {
      app.run(`dismiss();openView('person','${id}','${tab}')`)
      out[id + ' ' + tab] = app.nodes.panel.innerHTML
    }
  }
  app.run('dismiss()')
  return out
}
function peopleViews({ run, nodes }) {
  const out = {}
  for (const mode of ['tree', 'graph', 'pedigree', 'fan']) {
    run(`page='Tree';mode='${mode}';chosen='moss';chart()`)
    out[mode] = nodes.main.innerHTML
  }
  run(`go('People')`)
  out.People = nodes.list.innerHTML
  run(`researchSection='Timeline';go('Research')`)
  out.Research = nodes.regBody.innerHTML
  run(`$('query').value='fiction';searchHits()`)
  out.search = nodes.hits.innerHTML
  out.options = run('personOptions()')
  run(`openView('newRecord')`)
  out.recordLinks = nodes.panel.innerHTML
  run('dismiss()')
  return out
}

test('Born and died fill in for empty or Private dates, and Private is never shown as a date', async () => {
  const app = await openDated()
  const date = id => app.run(`dates(shown('${id}'))`)
  assert.equal(date('wren'), '1987')
  assert.equal(date('moss'), 'Dates unknown')
  assert.equal(date('dell'), 'd. 2001')
  assert.equal(app.run(`dates({dates:'Private',born:'1987'})`), '1987')
  for (const text of ['m. 1929', 'c. 1867 - 1942?', 'recorded 1799?', 'Reported in sources']) {
    assert.equal(app.run(`dates({dates:${JSON.stringify(text)},born:'',died:''})`), text)
  }
  assert.equal(app.run(`dates({dates:'',born:'1711',died:'1780'})`), '1711 · d. 1780')
  const all = dated(app)
  for (const [name, html] of Object.entries(all)) assert.doesNotMatch(html.replaceAll('Private notes', ''), /Private/, name)
  for (const name of ['tree', 'People', 'Research', 'search', 'options', 'recordLinks', 'wren Overview', 'wren Timeline']) assert.match(all[name], /1987/, name)
  assert.match(all['wren Overview'], /Original research profile/)
})

test('Recorded dates stay unchanged when born or died is also set', async () => {
  const app = await openDated()
  assert.equal(app.run(`dates(shown('ash'))`), 'c. 1700')
  for (const p of [
    { dates: '1702 - 6 June 1760', born: '', died: '6 June 1760' },
    { dates: 'c. 1702 - 10 Jan 1772', born: '', died: '10 January 1772' },
    { dates: 'c. 1702', born: '1703', died: '' },
  ]) assert.equal(app.run(`dates(${JSON.stringify(p)})`), p.dates)
})

test('The living details setting hides dates and stories of living people only', async () => {
  const local = new Map()
  const app = await openDated({ local })
  const found = q => app.run(`peopleList('${q}').join()`)
  const before = app.run('JSON.stringify([state,people])')
  assert.equal(found('thimbles'), 'wren')
  app.run(`openView('settings')`)
  assert.match(app.nodes.panel.innerHTML, /aria-pressed="true"[^>]*data-act="living:On"/)

  await app.run(`action('living:Off')`)
  assert.match(app.nodes.panel.innerHTML, /aria-pressed="true"[^>]*data-act="living:Off"/)
  const off = dated(app)
  for (const [name, html] of Object.entries(off)) assert.doesNotMatch(html, /1987|thimbles|Moss paints/, name)
  assert.match(off['wren Overview'], /Wren Fiction[\s\S]*Lanternfen[\s\S]*details are hidden/)
  assert.match(off.People, /Wren Fiction/)
  assert.equal(found('thimbles'), '')
  assert.equal(found('1987'), '')
  assert.equal(found('wren'), 'wren')
  // People with a death date, or simply no death date recorded, are unaffected.
  assert.match(off['dell Overview'], /d\. 2001[\s\S]*beehives/)
  assert.match(off['fern Overview'], /m\. 1929[\s\S]*lanterns/)
  assert.equal(found('beehives'), 'dell')
  assert.equal(app.run('JSON.stringify([state,people])'), before)
  app.run(`openView('edit','wren')`)
  assert.match(app.nodes.panel.innerHTML, /value="1987"/, 'The editor keeps real values so saving cannot blank them')

  const again = await openDated({ local })
  assert.equal(again.run(`dates(shown('wren'))`), 'Dates unknown')
  again.run(`openView('settings')`)
  await again.run(`action('living:On')`)
  assert.equal(again.run(`dates(shown('wren'))`), '1987')
  assert.equal((await openDated({ local })).run('showLiving'), true)
})

test('The read-only demo has the living details setting', async () => {
  const app = await open(true)
  await app.run(`action('settings')`)
  assert.match(app.nodes.panel.innerHTML, /data-act="living:On"/)
  const before = app.nodes.main.innerHTML
  await app.run(`action('living:Off')`)
  assert.equal(app.run('showLiving'), false)
  assert.equal(app.nodes.main.innerHTML, before)
  assert.deepEqual(app.log, { writes: [], disk: 0 })
})

// Two library records with stored pictures, as an uploaded archive holds them.
async function openPictures() {
  const app = await open(false)
  app.run(`globalThis.Image = class { set src(url) { globalThis.requested = url } }
  D.pictures = { SAMPLE1: 'media/3.jpg', SAMPLE2: 'media/garden (1).jpg' }
  D.library = D.library.filter(r => r.id in D.pictures)
  for (const r of D.library) r.pic = r.id
  apply(empty())`)
  return app
}

test('A stored picture opens in the viewer instead of reporting a missing file', async () => {
  const app = await openPictures()
  await app.run(`action('view:SAMPLE1')`)
  assert.equal(app.nodes.toast?.textContent, undefined)
  assert.equal(app.nodes.viewer.open, true)
  assert.equal(app.run('requested'), '/data/media/3.jpg')
})

test('Only uploads and stored files under /data/ can be viewed', async () => {
  const app = await open(false)
  const accepts = url => Boolean(app.run(`viewable(${JSON.stringify(url)})`))
  const media = '/api/media/' + 'a'.repeat(64)
  for (const url of ['/data/media/3.jpg', '/data/media/garden%20(1).jpg', '/data/media/M%E2%80%99s.png', media, 'data:image/png;base64,AAAA']) assert.ok(accepts(url), url)
  for (const url of ['', null, 7, 'media/3.jpg', '/data/', '/data/../api/state', '/data/%2e%2e/api/state', '/data/media/..%2f..%2fapi', '/data//evil.test/a.jpg',
    '/data/media%2F3.jpg', '/data/media/%zz.jpg', '/data/media/3.jpg?x=1', '/data/media/3.jpg#x', '/data/media/"onload=".jpg', '/data\\media\\3.jpg',
    '//evil.test/data/media/3.jpg', 'https://evil.test/data/media/3.jpg', 'https://archive.example.test/data/media/3.jpg', 'javascript:alert(1)', 'data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', '/api/state']) {
    assert.ok(!accepts(url), String(url))
  }
  app.run(`viewImages([{url:'https://evil.test/a.jpg'}])`)
  assert.ok(!app.nodes.viewer?.open)
  assert.equal(app.nodes.toast.textContent, 'This file is unavailable.')
})

test('The viewer steps through the current list and stops at each end', async () => {
  const app = await openPictures()
  const key = key => app.nodes.viewer.onkeydown({ key, target: {}, preventDefault() {}, stopPropagation() {} })
  const title = () => app.nodes.imageTitle.innerHTML
  app.run(`register.group='images';register.order='year';go('Records')`)
  assert.match(app.nodes.regMatches.innerHTML, /data-act="view:SAMPLE1"[\s\S]*data-act="doc:SAMPLE1"[\s\S]*data-act="view:SAMPLE2"/)
  await app.run(`action('view:SAMPLE1')`)
  assert.match(title(), /Lanternfen welcome register[\s\S]*1 of 2/)
  key('ArrowLeft')
  assert.match(title(), /1 of 2/)
  key('ArrowRight')
  assert.match(title(), /Wispbarrow garden notebook[\s\S]*2 of 2/)
  assert.equal(app.run('requested'), '/data/media/garden%20(1).jpg')
  key('ArrowRight')
  assert.match(title(), /2 of 2/)
  // A filter narrows the list, and one image needs no previous or next.
  app.run(`$('viewer').close();register.q='EX-001'`)
  await app.run(`action('view:SAMPLE1')`)
  assert.doesNotMatch(app.nodes.viewer.innerHTML, /data-step/)
})

test('Certainty follows the reviewed level, then the tentative flag, then the wording', async () => {
  const app = await open(false)
  const link = e => app.run(`linkCertainty(${JSON.stringify(e)})`)
  for (const [assessment, level] of [['Confirmed.', 'Confirmed'], ['Probable — two entries agree', 'Probable'], ['Probable within proposed branch', 'Probable'], ['Possible.', 'Tentative'],
    ['Possible sibling', 'Tentative'], ['Candidate.', 'Tentative'], ['Tentative — one entry', 'Tentative'], ['Weak lead.', 'Tentative'], ['Named in parish entry', 'Tentative'], ['Not confirmed', 'Tentative'], ['', 'Tentative'], [undefined, 'Tentative']]) {
    assert.equal(link({ tentative: true, assessment }), level, assessment)
    assert.equal(link({ tentative: false, assessment }), 'Confirmed', assessment)
  }
  assert.equal(link({ tentative: true, assessment: 'Confirmed.', certainty: 'Tentative' }), 'Tentative')
  assert.equal(link({ tentative: true, assessment: 'Possible.', certainty: 'Nonsense' }), 'Tentative')
  for (const [grade, level] of [['Confirmed', 'Confirmed'], ['Family', 'Confirmed'], ['Probable', 'Probable'], ...['Possible', 'Related lead', 'Candidate', 'Lead', 'Parents named', 'Weak lead', 'Disputed', 'Granddaughter recorded', 'Personal', undefined].map(g => [g, 'Tentative'])]) {
    assert.equal(app.run(`personCertainty(${JSON.stringify({ grade })})`), level, grade)
  }
})

test('Every parent and sibling link shows its certainty in the tree, graph and profile', async () => {
  const app = await open(false)
  app.run(`D.relationships[0].tentative=true;D.relationships[0].assessment='Probable — made up'
  D.relationships.push({type:'sibling',from:'g',to:'reed',assessment:'Possible sibling',tentative:true,refs:[]})
  D.people.kit={name:'Kit Example',parents:['a','co'],refs:[],grade:'Weak lead'}
  apply(empty())`)
  const links = app.run(`edges.filter(e=>['parent','sibling'].includes(e.type)).length`)
  for (const mode of ['tree', 'graph']) {
    app.run(`mode='${mode}';chart()`)
    const marks = [...app.nodes.main.innerHTML.matchAll(/class="mark (\w+)"/g)].map(m => m[1])
    assert.equal(marks.length, links, mode)
    assert.equal(marks.filter(m => m === 'probable').length, 2, mode)
    assert.equal(marks.filter(m => m === 'tentative').length, 3, mode)
  }
  const family = id => { app.run(`dismiss();openView('person','${id}','Family')`); return app.nodes.panel.innerHTML }
  assert.match(family('s'), /Parent<\/strong><span class="cert probable">/)
  assert.match(family('reed'), /Sibling<\/strong><span class="cert tentative">/)
  // Kit's own parent links are unreviewed, so the inferred sibling is tentative too.
  assert.match(family('s'), /Shared parent[\s\S]*Sibling<\/strong><span class="cert tentative">[\s\S]*Kit Example/)
  app.run(`dismiss();openView('person','kit')`)
  assert.match(app.nodes.panel.innerHTML, /cert tentative[\s\S]*Assessed as: Weak lead/)
})

test('A profile lists the source records and edits behind its certainty', async () => {
  const app = await open(false)
  app.run(`change({...empty(),people:{a:{born:'1975',story:'Secret text'}},links:{'parent~a~g':{...edges.find(e=>e.from==='a'&&e.to==='g'),certainty:'Probable',tentative:true,assessment:'Rechecked'}}},'Edit');openView('person','a')`)
  const html = app.nodes.panel.innerHTML
  assert.match(html, /Source records \(4\)[\s\S]*data-act="doc:SAMPLE1"/)
  assert.match(html, /Edits in this archive \(2\)[\s\S]*Profile edited[\s\S]*Born, Biography[\s\S]*Link edited: parent, Mera Example[\s\S]*cert probable[\s\S]*Rechecked/)
  assert.throws(() => app.run(`compose({...copy(state),links:{'parent~a~g':{...state.links['parent~a~g'],certainty:'Sure'}}})`), /Invalid family link/)
})

test('Each relationship type is named from both sides and can be reviewed', async () => {
  const app = await open(false)
  for (const [type, there, back] of [['parent', 'Parent', 'Child'], ['partner', 'Partner', 'Partner'], ['sibling', 'Sibling', 'Sibling'], ['granddaughter', 'Granddaughter', 'Grandparent'],
    ['grandchild', 'Grandchild', 'Grandparent'], ['grandson', 'Grandson', 'Grandparent'], ['nephew', 'Nephew', 'Uncle or aunt'], ['stepson', 'Stepson', 'Step-parent'], ['cousin', 'Relative (cousin)', 'Relative (cousin)']]) {
    const e = JSON.stringify({ type, from: 'x', to: 'y' })
    assert.equal(app.run(`relation(${e},'x')`), there)
    assert.equal(app.run(`relation(${e},'y')`), back)
  }
  app.run(`dismiss();openView('person','s','Family')`)
  assert.match(app.nodes.panel.innerHTML, /Grandparent<\/strong>[\s\S]*Mera Example/)
  app.run(`D.relationships.push({type:'nephew',from:'g',to:'co',assessment:'Possible.',tentative:true,refs:[]});apply(empty())
  var save;submit=fn=>{save=fn};linkEditor('g',String(edges.findIndex(e=>e.type==='nephew')))`)
  app.run(`save(new Map([['confidence','probable'],['assessment','Two entries agree'],['refs','']]))`)
  assert.equal(app.run(`linkCertainty(edges.find(e=>e.type==='nephew'))`), 'Probable')
})

test('Sample grandparent links agree with the recorded parents', async () => {
  const app = await open(false)
  const { people, relationships } = app.run('D')
  const parents = id => people[id].parents.filter(Boolean)
  const links = relationships.filter(e => e.type.startsWith('grand'))
  assert.ok(links.length)
  // The heading of the block that shows this person on the Family tab.
  const label = (id, relative) => {
    app.run(`dismiss();openView('person','${id}','Family')`)
    const block = app.nodes.panel.innerHTML.split('<div class="block">').slice(1).find(html => html.includes(people[relative].name))
    return block?.match(/<strong>([^<]+)<\/strong>/)[1]
  }
  for (const { from, to } of links) {
    const isGrandparent = (elder, id) => parents(id).flatMap(parents).includes(elder)
    const [elder, younger] = isGrandparent(from, to) ? [from, to] : [to, from]
    assert.ok(isGrandparent(elder, younger), `${from} and ${to} are not two generations apart`)
    assert.match(label(elder, younger), /^Grand(daughter|son|child)$/)
    assert.equal(label(younger, elder), 'Grandparent')
  }
  // A grandparent link must not move grandparents to the far side of their own child.
  const x = Object.fromEntries(app.run(`layout('tree',people,edges,'s').nodes`).map(n => [n.id, n.x]))
  const middle = id => parents(id).reduce((sum, p) => sum + x[p], 0) / 2
  assert.equal(middle('a') < middle('co'), x.a < x.co)
})

test('Stories come from biographies, pictured records, places and branches, without extra data', async () => {
  const app = await open(false)
  const ids = kind => app.run(`stories().filter(s=>s.kind==='${kind}').map(s=>s.id).join()`)
  assert.equal(ids('person').split(',').length, 7)
  assert.match(ids('record'), /record-SAMPLE4/)
  assert.doesNotMatch(ids('record'), /SAMPLE1\b|SAMPLE11/, 'A record without a picture is not a photo story')
  assert.equal(app.run(`stories().filter(s=>s.kind==='place').length`), 3)
  assert.equal(app.run(`stories().filter(s=>s.kind==='branch').length`), 2)
  // A saved biography and a new record both appear with no other step.
  app.run(`change({...copy(state),people:{new1:{name:'Pell Example',story:'Pell collects <b>buttons</b> in Wispbarrow.'}},records:{MINE:{id:'MINE',personal:true,title:'A new picture',year:1990,source:'Attic',url:'',ref:'',detail:'${'Someone wrote a few sentences. '.repeat(6)}',grade:'Personal',review:'',persons:['new1'],scan:'data:image/png;base64,AAAA',pdf:false}}},'Edit')`)
  assert.deepEqual(app.run(`JSON.stringify(findStory('person-new1').places)`), '["Wispbarrow"]')
  assert.equal(app.run(`findStory('person-new1').images[0].credit`), 'Attic')
  await app.run(`action('story:person-new1')`)
  assert.match(app.nodes.main.innerHTML, /Pell collects &lt;b&gt;buttons/)
  assert.match(app.nodes.main.innerHTML, /data-act="view:MINE"[\s\S]*Credit: Attic[\s\S]*data-act="person:new1"[\s\S]*data-act="sPlace:Wispbarrow"[\s\S]*data-act="doc:MINE"/)
  await app.run(`action('sPlace:Wispbarrow')`)
  assert.ok(app.run(`filterStories().every(s=>s.places.includes('Wispbarrow'))`))
  assert.match(app.nodes.storyList.innerHTML, /Pell Example/)
})

test('Story cards never repeat a picture, and an archive without stories explains what to add', async () => {
  const app = await open(true)
  app.run(`go('Stories')`)
  const used = [...app.nodes.storyList.innerHTML.matchAll(/<img [^>]*src="([^"]+)"/g)].map(m => m[1])
  assert.equal(used.length, 8)
  assert.equal(new Set(used).size, used.length)
  app.run(`D={...D,people:{x:{name:'Only Name',parents:[null,null],refs:[]}},relationships:[],library:[],branches:[],placeNotes:{},townRefs:{}};apply(empty());go('Stories')`)
  assert.match(app.nodes.main.innerHTML, /No stories yet/)
  assert.doesNotMatch(app.nodes.main.innerHTML, /newRecord/, 'The demo offers no editing')
})

test('Hiding living people removes their stories', async () => {
  const app = await openDated()
  assert.ok(app.run(`!!findStory('person-moss')`))
  app.run(`openView('settings')`)
  await app.run(`action('living:Off')`)
  assert.equal(app.run(`!!findStory('person-moss')`), false)
  assert.equal(app.run(`!!findStory('person-dell')`), true)
  assert.equal(app.run(`JSON.stringify([...stories(),...issues()]).includes('Moss paints')`), false)
  assert.equal(app.run(`missingDetails('moss').includes('dates')`), true, 'A hidden person is not counted as having dates')
  assert.equal(app.run(`issues().some(i=>i.kind==='detail'&&i.who[0]==='moss'&&/dates|biography/.test(i.text))`), false, 'A hidden date is not a research gap')
})

test('People can be filtered by side, branch, certainty and completeness', async () => {
  const app = await open(true)
  const list = filter => app.run(`peopleFilter={...peopleFilters(),...${JSON.stringify(filter)}};filterPeople().sort().join()`)
  assert.equal(list({ scope: 'side:maternal' }), 'co,ivar,reed,s')
  assert.equal(list({ scope: 'branch:1' }), 'a,co,ivar,reed')
  assert.equal(list({ detail: 'complete' }), 'a,co,s')
  assert.equal(list({ detail: 'parents' }), 'g,ivar,lumen,reed')
  assert.equal(list({ certainty: 'Tentative' }), '')
  assert.equal(app.run(`peopleFilter={...peopleFilters(),order:'oldest'};filterPeople()[0]`), 'reed')
  app.run(`go('People')`)
  await app.run(`action('pClear')`)
  assert.match(app.nodes.list.innerHTML, /7 people/)
})

test('Open questions are counted, ranked and filtered', async () => {
  const app = await open(false)
  const titles = filter => JSON.parse(app.run(`triageFilter={...triageFilters(),...${JSON.stringify(filter)}};JSON.stringify(filterIssues().map(i=>i.title))`))
  assert.deepEqual(titles({ kind: 'conflict' }), ['Two birth years for Venn'])
  assert.deepEqual(titles({ certainty: 'Probable' }), ['Kel Sample as parent of Danor Sample'])
  assert.deepEqual(titles({ status: 'Blocked' }), ['Brindlequay harbour roll'])
  assert.ok(titles({ priority: 'High' }).includes('Two birth years for Venn'))
  assert.ok(!titles({ scope: 'side:maternal' }).includes('Two birth years for Venn'))
  app.run(`D.library.push({id:'OWN',title:'Set by hand',grade:'Conflict',priority:'low',status:'Waiting for reply'});apply(empty())`)
  assert.deepEqual(titles({ status: 'Waiting for reply', priority: 'Low' }), ['Set by hand'])
  app.run(`triageFilter=triageFilters();researchSection='Questions';go('Research')`)
  assert.match(app.nodes.triageCounts.innerHTML, /<strong>2<\/strong>Conflicts/)
  assert.match(app.nodes.triageList.innerHTML, /data-act="linkEdit:co:\d+"/)
  await app.run(`action('rIssue:link')`)
  assert.equal((app.nodes.triageList.innerHTML.match(/class="issue /g) || []).length, 1)
})

test('Long lists load in steps', async () => {
  const app = await open(false)
  app.run(`for(let i=0;i<150;i++)D.people['n'+i]={name:'Number '+i,parents:[null,null],refs:[]};apply(empty());go('People')`)
  const cards = () => app.nodes.list.innerHTML.match(/class="person"/g).length
  assert.equal(cards(), 60)
  await app.run(`action('more:people')`)
  assert.equal(cards(), 120)
})
