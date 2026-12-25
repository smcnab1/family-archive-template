// Basic UTF-8 GEDCOM subset. Never fetch URLs or media named by an import.
// Identity matching is deliberate: no imported name replaces a local person.
function readGed(text) {
  if (typeof text !== 'string' || text.length > 5 * 1024 * 1024) throw Error('Choose a UTF-8 GEDCOM text file under 5 MB.')
  const lines = text.replace(/^\uFEFF/,'').split(/\r\n?|\n/)
  if (lines.length > 100000 || text.includes('\0') || text.includes('\ufffd')) throw Error('Check the file is UTF-8 and contains fewer than 100,000 lines.')
  const people = {}, links = [], persons = new Map(), family = new Map(), notes = new Map(), records = new Set()
  const token = Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(16).padStart(2,'0')).join('')
  const roots = [], stack = []
  for (const [i,raw] of lines.entries()) {
    if (!raw.trim()) continue
    const match = /^(\d{1,2})\s+(?:(@[^@\s]+@)\s+)?([\w-]+)(?:[ \t](.*))?$/.exec(raw.trimStart())
    if (!match || +match[1] > stack.length || +match[1] > 30) throw Error('Check the GEDCOM structure at line ' + (i+1) + '.')
    const [,level,key,tag,value=''] = match
    const node = {key, tag:tag.toUpperCase(), value, sub:[]}
    if (level === '0') {
      if (key && records.has(key)) throw Error('Duplicate GEDCOM record at line ' + (i+1) + '.')
      if (key) records.add(key)
      if (['INDI','FAM'].includes(node.tag) && !key) throw Error('Missing record ID at line ' + (i+1) + '.')
      if (node.tag === 'INDI') {
        if (persons.size >= 250) throw Error('Import no more than 250 people at a time.')
        persons.set(key,'ged' + token + 'i' + persons.size)
      }
      if (node.tag === 'FAM') {
        if (family.size >= 1000) throw Error('Import no more than 1,000 families at a time.')
        family.set(key,{p:[null,null],children:new Set(),union:false})
      }
      roots.push(node)
    } else stack[+level - 1].sub.push(node)
    stack.length = +level
    stack.push(node)
  }
  if (!persons.size) throw Error('No GEDCOM individuals found.')
  if (roots[0]?.tag === 'HEAD' && roots.at(-1)?.tag !== 'TRLR') throw Error('The GEDCOM file looks incomplete. Check the final TRLR record.')
  const all = (n,t) => n?.sub.filter(x=>x.tag === t) || []
  const first = (n,t) => n?.sub.find(x=>x.tag === t)
  const is7 = first(first(roots[0],'GEDC'),'VERS')?.value.startsWith('7.')
  const clean = value => is7 ? value.replace(/^@@/,'@') : value.replaceAll('@@','@')
  const read = n => !n ? '' : clean(n.value) + n.sub.map(x => x.tag === 'CONT' ? '\n' + clean(x.value) : x.tag === 'CONC' ? clean(x.value) : '').join('')
  const field = (n,t) => read(first(n,t)).trim()
  const resolve = key => {
    if (key === '@VOID@') return null
    const id = persons.get(key)
    if (!id) throw Error('A family points to a missing individual. Check the GEDCOM export.')
    return id
  }
  for (const n of roots) if (n.key && ['NOTE','SNOTE'].includes(n.tag)) notes.set(n.key,read(n))
  const pairs = new Set()
  function link(type,from,to,assessment='') {
    if (!from || !to) return
    if (from === to) throw Error('An individual is linked to themselves.')
    const key = type + [from,to].sort().join('/')
    if (!pairs.has(key)) {
      if (pairs.size >= 1500) throw Error('Import fewer family links at a time.')
      pairs.add(key)
      links.push({type,from,to,assessment:assessment || 'GEDCOM import - check this link',tentative:true,refs:[]})
    }
  }
  const childFamilies = [], partnerFamilies = []
  let noteBudget = 4000000
  for (const n of roots) {
    if (n.tag === 'INDI') {
      const id = persons.get(n.key), birth = first(n,'BIRT'), death = first(n,'DEAT')
      const name = field(n,'NAME').replaceAll('/','').replace(/\s+/g,' ').trim() || 'Unnamed person'
      const person = people[id] = {name,story:'',parents:[null,null],born:field(birth,'DATE'),died:field(death,'DATE'),place:field(birth,'PLAC') || field(death,'PLAC'),notes:''}
      const comments = []
      for (const row of n.sub) {
        if (['NOTE','SNOTE'].includes(row.tag)) {
          const note = notes.get(row.value.trim()) ?? read(row)
          noteBudget -= note.length
          if (noteBudget < 0) throw Error('Import fewer notes at a time.')
          if (note.startsWith('Family story: ')) person.story = note.slice(14)
          else if (note.startsWith('Family connection: ')) person.place = note.slice(19)
          else if (note.startsWith('Original birth date: ')) person.born = note.slice(21)
          else if (note.startsWith('Original death date: ')) person.died = note.slice(21)
          else comments.push(note.startsWith('Archive note: ') ? note.slice(14) : note)
        }
        if (row.tag === 'FAMC') childFamilies.push([id,row.value.trim()])
        if (row.tag === 'FAMS') partnerFamilies.push([id,row.value.trim()])
        if (row.tag === 'ASSO') {
          const role = (field(first(row,'ROLE'),'PHRASE') || field(row,'RELA') || field(row,'ROLE')).toLowerCase()
          if (['partner','sibling','brother','sister','spouse'].includes(role)) {
            link(['partner','spouse'].includes(role)?'partner':'sibling',id,resolve(row.value.trim()),field(row,'NOTE'))
          } else if (role) comments.push('Association: ' + role + ' ' + row.value.trim() + ' ' + field(row,'NOTE'))
        }
      }
      if (field(birth,'PLAC')) comments.push('Birth place: ' + field(birth,'PLAC'))
      if (field(death,'PLAC')) comments.push('Death place: ' + field(death,'PLAC'))
      if (field(n,'SOUR')) comments.push('GEDCOM source: ' + field(n,'SOUR'))
      person.notes = comments.filter(Boolean).join('\n')
      if (person.notes.length > 250000) throw Error('An imported note is too large.')
    } else if (n.tag === 'FAM') {
      const f = family.get(n.key)
      for (const row of n.sub) {
        if (['HUSB','WIFE'].includes(row.tag)) {
          const slot = row.tag === 'HUSB' ? 0 : 1, id = resolve(row.value.trim())
          if (id && f.p[slot] && f.p[slot] !== id) throw Error('Conflicting family roles in the GEDCOM file.')
          if (id) f.p[slot] = id
        }
        if (row.tag === 'CHIL' && row.value.trim() !== '@VOID@') f.children.add(resolve(row.value.trim()))
        if (['MARR','ENGA'].includes(row.tag) && row.value.trim() !== 'N') f.union = true
      }
    }
  }
  for (const [id,key] of [...childFamilies,...partnerFamilies]) {
    if (key !== '@VOID@' && !family.has(key)) throw Error('An individual refers to a missing family.')
  }
  for (const [id,key] of childFamilies) family.get(key)?.children.add(id)
  for (const [id,key] of partnerFamilies) {
    const f = family.get(key)
    if (!f || f.p.includes(id)) continue
    if (f.p.every(Boolean)) throw Error('More than two parents in one family. Review the GEDCOM file first.')
    f.p[f.p.indexOf(null)] = id
  }
  for (const {p,children,union} of family.values()) {
    if (p[0] && p[0] === p[1]) throw Error('Duplicate parent in one family.')
    if (p.every(Boolean) && (union || !children.size)) link('partner',p[0],p[1])
    for (const id of children) {
      const slots = people[id].parents
      if (!p.some(Boolean)) {
        for (const sibling of children) if (id !== sibling) link('sibling',id,sibling)
        continue
      }
      if (slots.some(Boolean) && !p.filter(Boolean).every(x=>slots.includes(x))) throw Error('Multiple parent families need review before import.')
      if (!slots.some(Boolean)) people[id].parents = [...p]
    }
  }
  const active = new Set(), done = new Set()
  function visit(id) {
    if (!id || done.has(id)) return
    if (active.has(id)) throw Error('The imported parent links form a cycle.')
    active.add(id); people[id].parents.forEach(visit); active.delete(id); done.add(id)
  }
  Object.keys(people).forEach(visit)
  return {people,links}
}

function writeGed(people,edges = []) {
  // GEDCOM 7 family slots do not declare a person's sex or marital status.
  const lines = ['0 HEAD','1 GEDC','2 VERS 7.0','1 SOUR FamilyArchive']
  const ids = Object.keys(people), numbers = new Map(ids.map((id,i)=>[id,'@I'+(i+1)+'@']))
  const families = new Map(), familyOf = new Map(), roles = new Map(), associations = new Map()
  function row(level,tag,value) {
    const chunks = String(value ?? '').replaceAll('\0','').split(/\r\n?|\n/)
    for (const [i,chunk] of chunks.entries()) lines.push((i ? (level+1) + ' CONT' : level + ' ' + tag) + (chunk ? ' ' + chunk.replace(/^@/,'@@') : ''))
  }
  function dates(tag,value) {
    if (!value) return
    const original = String(value).trim()
    const normal = original.toUpperCase().replace(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\b/g,'$1')
    if (/^(?:(?:ABT|BEF|AFT|EST|CAL) )?(?:(?:\d{1,2} )?(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) )?\d{3,4}$/.test(normal)) {
      lines.push('1 '+tag,'2 DATE '+normal)
      if (normal === original) return
    }
    row(1,'NOTE',(tag === 'BIRT'?'Original birth date: ':'Original death date: ')+original)
  }
  for (const id of ids) {
    const slots = [0,1].map(i=>people[id].parents?.[i] || null)
    if (!slots.some(Boolean)) continue
    if (slots.some(p=>p && !numbers.has(p))) throw Error('A parent is missing from the export.')
    const key = JSON.stringify(slots)
    if (!families.has(key)) {
      const ref = '@F'+(families.size+1)+'@'
      families.set(key,{ref,slots,children:[]})
      for(const p of slots.filter(Boolean)) { if (!roles.has(p)) roles.set(p,[]); roles.get(p).push(ref) }
    }
    const family = families.get(key)
    family.children.push(id)
    familyOf.set(id,family.ref)
  }
  for (const e of edges) {
    if (!numbers.has(e.from) || !numbers.has(e.to)) continue
    if (!associations.has(e.from)) associations.set(e.from,[])
    associations.get(e.from).push(e)
  }
  for (const id of ids) {
    const p = people[id]
    lines.push('0 '+numbers.get(id)+' INDI')
    row(1,'NAME',String(p.name || 'Unnamed person').replace(/[\r\n]+/g,' '))
    dates('BIRT',p.born); dates('DEAT',p.died)
    if (p.place) row(1,'NOTE','Family connection: '+p.place)
    if (p.story) row(1,'NOTE','Family story: '+p.story)
    if (p.notes) row(1,'NOTE','Archive note: '+p.notes)
    if (p.source) row(1,'NOTE','Source: '+p.source)
    if (p.url) row(1,'NOTE','Source URL: '+p.url)
    if (p.refs?.length) row(1,'NOTE','Evidence IDs: '+p.refs.join(', '))
    if (p.dates) row(1,'NOTE','Archive dates: '+p.dates)
    if (p.location) row(1,'NOTE','Archive location: '+p.location)
    for (const ref of roles.get(id) || []) lines.push('1 FAMS '+ref)
    if (familyOf.has(id)) lines.push('1 FAMC '+familyOf.get(id))
    for (const e of associations.get(id) || []) {
      const note = [e.tentative?'Tentative':'',e.assessment,e.refs?.join(', ')].filter(Boolean).join(' - ')
      if (e.type === 'parent') {
        row(1,'NOTE','Parent link to '+people[e.to].name+' - '+note)
      } else {
        lines.push('1 ASSO '+numbers.get(e.to),'2 ROLE OTHER')
        row(3,'PHRASE',e.type)
        if (note) row(2,'NOTE',note)
      }
    }
  }
  for (const {ref,slots,children} of families.values()) {
    lines.push('0 '+ref+' FAM')
    if (slots[0]) lines.push('1 HUSB '+numbers.get(slots[0]))
    if (slots[1]) lines.push('1 WIFE '+numbers.get(slots[1]))
    for (const child of children) lines.push('1 CHIL '+numbers.get(child))
  }
  lines.push('0 TRLR')
  return lines.join('\r\n')+'\r\n'
}
