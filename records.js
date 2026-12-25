// Read-only projections over the research edition and the owner's additions.
// Keep user text as escaped text, including search values, titles and private notes.
const regFilters=()=>({q:'',group:'',grade:'',order:'featured'})
let register=regFilters(), researchSection='Branches', researchPlace='', researchLine='All'
const regNorm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const regJoin=(...items)=>items.filter(Boolean).map(v=>esc(String(v))).join(' · ')
const regSelect=(id,label,opts,value)=>'<select id="'+id+'" aria-label="'+label+'">'+opts.map(([k,n])=>'<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select>'
const regMemo=id=>state.memo?.[id]||{}
const regRecord=id=>records.find(r=>r.id===id)
const regHasImage=r=>!!((r.pic&&D.pictures?.[r.pic])||(r.scan&&!r.pdf))
const archiveFile=path=>{if(!path||typeof path!=='string'||path.includes('..')||!/^([\w-]+\/)*[\w ()\-.,’]+$/.test(path))return '';return '/data/'+path.split('/').map(encodeURIComponent).join('/')}
const regSource=r=>r.pic&&D.pictures?.[r.pic]?archiveFile(D.pictures[r.pic]):safeMedia(r.scan)
const regPeople=r=>Object.keys(people).filter(id=>people[id].refs?.includes(r.id)||r.persons?.includes(id))
const regDetails=(title,html)=>html?'<details><summary>'+esc(title)+'</summary>'+html+'</details>':''
function regImage(r){
  const src=regHasImage(r)&&regSource(r)
  return src?'<img loading="lazy" decoding="async" alt="" src="'+esc(src)+'">':''
}
function recordRow(id){
  const r=regRecord(id)
  if(!r)return ''
  return btn('doc:'+id,'<span class="tag" style="max-width:7rem;overflow-wrap:anywhere">'+esc(id)+'</span><span class="flex">'+esc(r.title)+'<small>'+regJoin(r.year,r.grade,regMemo(id).flag?'Saved':'')+'</small></span>'+icon('next'),'entry')
}
function regResults(){
  const {group,grade,q,order}=register, query=regNorm(q).trim(), terms=query.split(/\s+/)
  const matchID=records.some(r=>regNorm(r.id)===query)
  const list=records.filter(r=>{
    if(grade&&grade!==r.grade)return false
    if(group==='images'&&!regHasImage(r)||group==='saved'&&!regMemo(r.id).flag||group==='personal'&&!r.personal)return false
    if(group==='leads'&&!['Access limit','Conflict','Search log','Unlinked'].includes(r.grade))return false
    if(!query)return true
    if(matchID)return regNorm(r.id)===query
    const content=regNorm([r.id,r.year,r.title,r.grade,r.source,r.url,r.ref,r.detail,r.check,r.next,r.confidence,D.transcriptions?.[r.id]?.flat().join(" "),r.review,regMemo(r.id).text,...regPeople(r).map(id=>people[id].name)].join(' '))
    return terms.every(t=>content.includes(t))
  })
  const rank=r=>r.personal?-1:regHasImage(r)?0:1
  return list.sort((a,b)=>order==='id'?a.id.localeCompare(b.id,'en',{numeric:true}):order==='year'?(Number(a.year)||9999)-(Number(b.year)||9999):order==='latest'?(Number(b.year)||0)-(Number(a.year)||0):rank(a)-rank(b))
}
function regRender(){
  const list=regResults()
  $('regCount').textContent=list.length+' of '+records.length+' records'
  $('regMatches').innerHTML=list.length?list.map(r=>btn('doc:'+r.id,regImage(r)+'<span class="eyebrow" style="display:block">'+regJoin(r.id,r.year||'Undated',regMemo(r.id).flag?'Saved':'')+'</span><strong>'+esc(r.title)+'</strong><small>'+regJoin(r.grade,r.ref||r.source)+'</small>','tile')).join(''):'<p>No matches. Try another name or clear the filters.</p>'
  $('regClear').hidden=!(register.grade||register.group||register.q||register.order!=='featured')
}
function recordsPage(){
  const groups=[['','All records'],['images','With images'],['saved','Saved for review'],['personal','My additions'],['leads','Conflicts & gaps']].filter(([k])=>!readOnly()||!['saved','personal'].includes(k))
  const grades=[['','All assessments'],...[...new Set(records.map(r=>r.grade).filter(Boolean))].sort().map(x=>[x,x])]
  const order=[['featured','Featured first'],['year','Earliest first'],['latest','Latest first'],['id','Record ID']]
  $('main').innerHTML='<section class="wrap"><div class="actions"><h1 style="margin:0">Records</h1>'+(readOnly()?'':btn('newRecord',icon('plus')+'Add record','primary'))+'</div><div class="tools row"><input type="search" autocomplete="off" placeholder="Name, place or reference" aria-label="Search records and notes" id="regQ" value="'+esc(register.q)+'">'+regSelect('regGroup','Collection',groups,register.group)+regSelect('regGrade','Evidence assessment',grades,register.grade)+regSelect('regOrder','Order',order,register.order)+'</div><div class="actions"><small role="status" id="regCount"></small><div class="row"><span id="regClear">'+btn('rClear','Clear filters')+'</span>'+btn('rCSV',icon('save')+'CSV','border',readOnly()?'Export filtered records as CSV':'Export filtered records with private notes as CSV')+'</div></div><div class="grid" id="regMatches"></div></section>'
  $('regQ').oninput=e=>{register.q=e.target.value;regRender()}
  for(const key of ['Group','Grade','Order'])$('reg'+key).onchange=e=>{register[key.toLowerCase()]=e.target.value;regRender()}
  regRender()
}
function regCSV(){
  const list=regResults()
  if(!list.length)return tell('No matching records to export.')
  const quote=v=>'"'+String(v??'').replace(/^(?=\s*[=+@\-]|[\t\r\n])/,"'").replaceAll('"','""')+'"'
  const rows=[['ID','Year','Title','Status','Reference','Repository','Source URL','Evidence and limits','Reviewed','Image in tree','Related IDs','Saved','Private notes'],...list.map(r=>[r.id,r.year,r.title,r.grade,r.ref,r.source,r.url,[r.check,r.detail,r.confidence,r.next].filter(Boolean).join(' '),r.review,regHasImage(r)?'Yes':'',D.related[r.id],regMemo(r.id).flag?'Yes':'',regMemo(r.id).text])]
  download('archive-records-private.csv','\ufeff'+rows.map(row=>row.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8')
}
function regTranscript(id){
  const table=D.transcriptions?.[id]
  if(!table)return ''
  const row=(values,tag)=>'<tr>'+values.map(v=>'<'+tag+'>'+esc(v)+'</'+tag+'>').join('')+'</tr>'
  return regDetails('Transcription','<div role="region" tabindex="0" aria-label="Scrollable transcription" class="scroller"><table><thead>'+row(table[0],'th')+'</thead><tbody>'+table.slice(1).map(values=>row(values,'td')).join('')+'</tbody></table></div>')
}
function recordDetail(id){
  const r=regRecord(id)
  if(!r)return '<p>Record unavailable.</p>'
  const memo=regMemo(id), peopleHere=regPeople(r), related=(D.related[id]||'').split(' ').filter(k=>regRecord(k))
  const image=regImage(r)
  const attachment=r.pdf&&r.scan&&safeMedia(r.scan)
  return '<div class="actions"><span class="tag" style="max-width:7rem;overflow-wrap:anywhere">'+esc(id)+'</span><small>'+regJoin(r.year||'Undated',r.grade)+'</small>'+(r.personal&&!readOnly()?btn('editRecord:'+id,icon('edit')+'Edit','border'):'')+'</div><h2>'+esc(r.title)+'</h2><p class="muted">'+esc(r.ref||'')+'</p>'+
    (r.expansion?'<div class="note"><strong>Expansion review</strong><p>'+esc(r.check)+'</p><small>'+esc(r.confidence)+'</small></div>':'')+
    (image?btn('view:'+id,'<span class="evidence full">'+image+'<span class="row" style="justify-content:center">'+icon('zoom')+'Enlarge image'+'</span></span>','border full','View original image for '+r.title):'')+
    (attachment?'<a download="archive-record-'+esc(id)+'.pdf" href="'+esc(attachment)+'">'+icon('save')+'Download PDF</a>':'')+
    '<p class="copy" style="margin-top:1rem">'+esc(r.detail||'')+'</p>'+regTranscript(id)+(r.next?regDetails('Next check','<p>'+esc(r.next)+'</p>'):'')+
    '<div class="note"><strong>'+esc(r.source||'Private addition')+'</strong>'+(r.review?'<small>Reviewed '+esc(r.review)+'</small>':'')+
    (r.url?external(r.url,'Open source'):'')+(D.manifest||[]).filter(m=>m&&m.id===id&&typeof m.file==='string'&&archiveFile(m.file)).map(m=>'<a href="'+esc(archiveFile(m.file))+'" target="_blank" rel="noopener noreferrer">'+icon('save')+esc(String(m.original||m.file).split('/').pop())+'</a>').join('')+'</div>'+
    (readOnly()?'':'<label class="row" style="min-height:44px"><input id="flag" type="checkbox" '+(memo.flag?'checked':'')+'>Save for review</label><label>Private notes<textarea id="memo" placeholder="Reading, correction or question">'+esc(memo.text||'')+'</textarea></label>')+
    regDetails('People linked to this record ('+peopleHere.length+')',peopleHere.map(id=>personRow(id)).join(''))+
    regDetails('Related records ('+related.length+')',related.map(recordRow).join(''))+
    regDetails('Citation & provenance','<p>'+regJoin(id,r.title,r.year,r.source,r.ref,r.url,r.review)+'</p>')
}
function researchBodies(){
  const rows=s=>(s||'').split(' ').filter(Boolean).map(recordRow).join('')
  if(researchSection==='Branches'){
    return D.branches.map(([name,why,codes])=>regDetails(name,'<p>'+esc(why)+'</p>'+rows(codes))).join('')||
      '<p>Use the tree and linked records to review family branches.</p>'
  }
  if(researchSection==='Timeline'){
    const events=[]
    for(const id of Object.keys(people)){
      const p=shown(id)
      if(researchLine==='Family'&&p.grade!=='Family')continue
      for(const [date,label] of [[p.born,'Birth'],[p.died,'Death']])if(date)events.push([date,p.name,label,'person:'+id])
    }
    for(const r of records){
      if(!r.year||researchLine==='Family'&&!['Family','Family account'].includes(r.grade))continue
      events.push([String(r.year),r.title,regJoin(r.id,r.grade),'doc:'+r.id])
    }
    const year=row=>Number(String(row[0]).match(/\d{4}/)?.[0]||9999)
    events.sort((a,b)=>year(a)-year(b))
    return regSelect('researchFilter','Timeline scope',[['All','All dated entries'],['Family','Family accounts & events']],researchLine)+'<p class="note">Record dates may refer to publication or registration. Dates from proposed branches remain provisional.</p>'+
      events.map(([date,title,label,action])=>btn(action,'<span class="tag" style="max-width:7rem">'+esc(date)+'</span><span class="flex">'+esc(title)+'<small>'+label+'</small></span>'+icon('next'),'entry')).join('')
  }
  if(researchSection==='Places'){
    const locations=p=>[...new Set([p.place,p.location].filter(Boolean).flatMap(v=>v.split(' · ')).filter(v=>v!=='Family account'))]
    const places=[...new Set([...Object.keys(D.townRefs),...Object.keys(D.placeNotes),...Object.values(people).flatMap(locations)])].sort()
    if(!places.length)return '<p>No places are recorded yet.</p>'
    if(!places.includes(researchPlace))researchPlace=places[0]
    const ids=Object.keys(people).filter(id=>locations(people[id]).includes(researchPlace))
    const linked=rows(Object.hasOwn(D.townRefs,researchPlace)?D.townRefs[researchPlace]:'')
    return regSelect('researchFilter','Location',places.map(x=>[x,x]),researchPlace)+
      '<p class="note">'+esc((Object.hasOwn(D.placeNotes,researchPlace)&&D.placeNotes[researchPlace])||'Places include research leads. A profile connection does not establish a birthplace.')+'</p>'+
      (ids.length?'<h3>People</h3>'+ids.map(id=>personRow(id)).join(''):'')+(linked?'<h3>Selected evidence</h3>'+linked:'')
  }
  return D.logbook.map(([name,body])=>regDetails(name,'<p>'+esc(body)+'</p>')).join('')||
    '<p>No research log entries.</p>'
}
function regResearchBody(){
  $('regBody').innerHTML=researchBodies()
  if($('researchFilter'))$('researchFilter').onchange=e=>{
    if(researchSection==='Timeline')researchLine=e.target.value
    else researchPlace=e.target.value
    regResearchBody()
    $('researchFilter').focus({preventScroll:true})
  }
}
function researchPage(){
  const sections=['Branches','Timeline','Places','Log']
  $('main').innerHTML='<section class="wrap" style="max-width:880px"><h1>Research</h1><div class="seg" role="group" aria-label="Research sections">'+sections.map(n=>'<button type="button" id="regTab'+n+'" aria-pressed="'+(researchSection===n)+'" data-act="rSection:'+n+'">'+n+'</button>').join('')+'</div><div id="regBody" style="margin-top:1.5rem"></div></section>'
  regResearchBody()
}
function recordAction(a,b,c){
  if(a==='rSection'){
    researchSection=b
    researchPage()
    $('regTab'+b)?.focus({preventScroll:true})
  }else if(a==='rClear'){
    register=regFilters()
    recordsPage()
    $('regQ').focus({preventScroll:true})
  }else if(a==='rCSV')regCSV()
  else return false
  return true
}
