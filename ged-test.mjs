import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const {readGed,writeGed} = runInNewContext(readFileSync(new URL('./ged.js',import.meta.url),'utf8')+';({readGed, writeGed})',{crypto})
test('Full archive round trip retains all names, dates, stories, parent slots and sibling links',()=>{
  const d=JSON.parse(readFileSync(new URL('./sample-data/archive.json',import.meta.url),'utf8'))
  const text=writeGed(d.people,d.relationships)
  const q=readGed(text), oldIds=Object.keys(d.people), newIds=Object.keys(q.people)
  assert.equal(oldIds.length,newIds.length)
  assert.equal(q.links.length,d.relationships.filter(e=>['partner','sibling'].includes(e.type)).length)
  assert.ok(q.links.every(e=>e.tentative))
  for (const [i,id] of oldIds.entries()) {
    const p=d.people[id], r=q.people[newIds[i]]
    for (const key of ['name','story','born','died','place']) assert.equal(r[key],p[key] || '')
    for (const index of [0,1]) assert.equal(r.parents[index],newIds[oldIds.indexOf(p.parents[index])] || null)
  }
  assert.doesNotMatch(text,/^\d+ (MARR|SEX|LIVN)\b/m)
  assert.match(text,/3 PHRASE granddaughter/)
})
test('GEDCOM 5.5 family pointers, continuation lines, isolated duplicate names and no fabricated couples',()=>{
  const sample = '\uFEFF0 HEAD\n1 GEDC\n2 VERS 5.5.1\n0 @A@ INDI\n1 NAME A /Example/\n1 BIRT\n2 DATE 1945\n2 PLAC Lanternfen\n1 NOTE one\n2 CONT two\n2 CONC three\n1 FAMC @F1@\n0 @B@ INDI\n1 NAME B /Example/\n0 @C@ INDI\n1 NAME B /Example/\n0 @F1@ FAM\n1 HUSB @B@\n1 WIFE @C@\n0 TRLR'
  const d=readGed(sample), ids=Object.keys(d.people)
  assert.equal(ids.length,3)
  assert.equal(d.links.length,0)
  assert.deepEqual([...d.people[ids[0]].parents],ids.slice(1))
  assert.equal(d.people[ids[0]].name,'A Example')
  assert.match(d.people[ids[0]].notes,/one\ntwothree/)
  assert.ok(ids.every(id=>/^ged[a-z0-9]{2,52}$/.test(id)))
  assert.notEqual(Object.keys(readGed(sample).people)[0], ids[0])
  assert.equal(readGed(sample.replace('0 TRLR','1 MARR Y\n0 TRLR')).links[0].type,'partner')
})
test('Multiline notes are escaped and records cannot be injected',()=>{
  const notes='Family story: not a story\n@NEW@\n0 @IE@ INDI\n1 NAME Extra'
  const value=readGed(writeGed({a:{name:'Tavi Example',notes,story:'actual story'}},[]))
  assert.equal(Object.keys(value.people).length,1)
  assert.equal(Object.values(value.people)[0].notes,notes)
  assert.equal(Object.values(value.people)[0].story,'actual story')
})
test('Reject excess, cyclic, truncated, ambiguous and missing individuals',()=>{
  assert.throws(()=>readGed(Array.from({length:251},(_,i)=>'0 @I'+i+'@ INDI').join('\n')),/250/)
  assert.throws(()=>readGed('0 HEAD\n0 @I1@ INDI'),/incomplete/)
  assert.throws(()=>readGed('0 @I@ INDI\n0 @I@ INDI'),/Duplicate/)
  assert.throws(()=>readGed('0 @I@ INDI\n0 @F@ FAM\n1 CHIL @I@\n1 HUSB @I@'),/cycle/)
  assert.throws(()=>readGed('0 @I@ INDI\n0 @F@ FAM\n1 CHIL @I@\n1 HUSB @X@'),/missing/)
})
