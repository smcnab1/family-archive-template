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
const regSource=r=>r.pic&&D.pictures?.[r.pic]?archiveFile(D.pictures[r.pic]):safeMedia(r.scan)
const regPeople=r=>Object.keys(people).filter(id=>people[id].refs?.includes(r.id)||r.persons?.includes(id))
const regFiles=id=>(D.manifest||[]).filter(m=>m&&m.id===id&&typeof m.file==='string'&&archiveFile(m.file))
const regHasPDF=r=>!!(r.pdf&&r.scan)||regFiles(r.id).some(m=>/\.pdf$/i.test(m.file))
const regCollections=()=>[['','All records'],['images','With images'],['saved','Saved for review'],['personal','My additions'],['leads','Conflicts & gaps']].filter(([k])=>!readOnly()||!['saved','personal'].includes(k))
const regDetails=(title,html,open=false)=>html?'<details'+(open?' open':'')+'><summary>'+esc(title)+'</summary>'+html+'</details>':''
function regImage(r){
  const src=regHasImage(r)&&regSource(r)
  return src?'<img loading="lazy" decoding="async" alt="" src="'+esc(src)+'">':''
}
function recordRow(id){
  const r=regRecord(id)
  if(!r)return ''
  return btn('doc:'+id,'<span class="year">'+esc(r.year||'Undated')+'</span><span class="flex">'+esc(r.title)+'<small>'+esc([id,r.grade,regMemo(id).flag&&'Saved'].filter(Boolean).join(', '))+'</small></span>'+icon('next'),'entry')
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
// The images collection is a picture wall: the picture opens the viewer and the caption opens the record.
function regTile(r){
  const image=regImage(r),year=esc(r.year||'Undated')
  if(register.group==='images'&&image)return '<li class="picture">'+btn('view:'+r.id,image,'frame','Enlarge image: '+r.title)+btn('doc:'+r.id,'<strong>'+esc(r.title)+'</strong><small>'+year+'</small>','caption')+'</li>'
  const from=r.source||r.ref
  return '<li>'+btn('doc:'+r.id,image+'<span class="face"><span class="year">'+year+'</span><strong>'+esc(r.title)+'</strong>'+(from?'<small>'+esc(from)+'</small>':'')+'<span class="facts">'+(r.grade?'<span class="tag">'+esc(r.grade)+'</span>':'')+(regHasPDF(r)?'<span class="tag">'+icon('file')+'PDF</span>':'')+(regMemo(r.id).flag?'<span class="tag">'+icon('check')+'Saved</span>':'')+'</span></span>','tile')+'</li>'
}
function regRender(){
  const list=regResults()
  $('regCount').textContent=list.length+' of '+records.length+' records'
  $('regMatches').className=register.group==='images'?'pictures':'grid cards'
  $('regMatches').innerHTML=list.length?list.map(regTile).join(''):'<li class="empty">No matches. Try another name or clear the filters.</li>'
  $('regClear').hidden=!(register.grade||register.group||register.q||register.order!=='featured')
}
function recordsPage(){
  const grades=[['','All assessments'],...[...new Set(records.map(r=>r.grade).filter(Boolean))].sort().map(x=>[x,x])]
  const order=[['featured','Featured first'],['year','Earliest first'],['latest','Latest first'],['id','Record ID']]
  $('main').innerHTML='<section class="wrap records"><div class="actions"><h1>Records</h1>'+(readOnly()?'':btn('newRecord',icon('plus')+'Add record','primary'))+'</div>'+
    '<div class="collections" role="group" aria-label="Collection">'+regCollections().map(([k,n])=>'<button type="button" id="regGroup'+k+'" aria-pressed="'+(k===register.group)+'" data-act="rGroup:'+k+'">'+esc(n)+'</button>').join('')+'</div>'+
    '<div class="tools"><input type="search" autocomplete="off" placeholder="Name, place or reference" aria-label="Search records and notes" id="regQ" value="'+esc(register.q)+'">'+regSelect('regGrade','Evidence assessment',grades,register.grade)+regSelect('regOrder','Order',order,register.order)+'</div>'+
    '<div class="actions results"><small role="status" id="regCount"></small><div class="row"><span id="regClear">'+btn('rClear','Clear filters')+'</span>'+btn('rCSV',icon('save')+'CSV','border',readOnly()?'Export filtered records as CSV':'Export filtered records with private notes as CSV')+'</div></div><ul id="regMatches"></ul></section>'
  $('regQ').oninput=e=>{register.q=e.target.value;regRender()}
  for(const key of ['Grade','Order'])$('reg'+key).onchange=e=>{register[key.toLowerCase()]=e.target.value;regRender()}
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
  const file=(link,name,label)=>'<a class="file" '+link+'>'+icon('file')+'<span class="flex">'+esc(name)+'<small>'+label+'</small></span></a>'
  const files=(attachment?file('download="archive-record-'+esc(id)+'.pdf" href="'+esc(attachment)+'"','Attached document','Download PDF'):'')+
    regFiles(id).map(m=>file('href="'+esc(archiveFile(m.file))+'" target="_blank" rel="noopener noreferrer"',String(m.original||m.file).split('/').pop(),'Open in a new tab')).join('')
  const facts=[['Date',r.year||'Undated'],['Source',r.source||'Private addition'],['Reference',r.ref],['Assessment',r.grade],['Reviewed',r.review],['Record ID',id]].filter(([,v])=>v)
  return '<article class="record"><div class="actions"><span class="year">'+esc(r.year||'Undated')+'</span>'+(r.personal&&!readOnly()?btn('editRecord:'+id,icon('edit')+'Edit','border'):'')+'</div><h2>'+esc(r.title)+'</h2>'+
    (image?btn('view:'+id,image+'<span class="enlarge">'+icon('zoom')+'Enlarge image</span>','plate','Enlarge image: '+r.title):'')+
    (r.detail?'<p class="copy lead">'+esc(r.detail)+'</p>':'')+
    (r.expansion?'<div class="note"><strong>Expansion review</strong><p>'+esc(r.check)+'</p><small>'+esc(r.confidence)+'</small></div>':'')+
    (files?'<h3>Documents</h3>'+files:'')+regTranscript(id)+(r.next?regDetails('Next check','<p>'+esc(r.next)+'</p>'):'')+
    '<h3>About this record</h3><dl class="facts">'+facts.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl>'+(r.url?external(r.url,'Open source'):'')+
    regDetails('People linked to this record ('+peopleHere.length+')',peopleHere.map(id=>personRow(id)).join(''),peopleHere.length<5)+
    regDetails('Related records ('+related.length+')',related.map(recordRow).join(''))+
    (readOnly()?'':'<h3>Your review</h3><label class="row check"><input id="flag" type="checkbox" '+(memo.flag?'checked':'')+'>Save for review</label><label>Private notes<textarea id="memo" placeholder="Reading, correction or question">'+esc(memo.text||'')+'</textarea></label>')+
    regDetails('Citation & provenance','<p>'+regJoin(id,r.title,r.year,r.source,r.ref,r.url,r.review)+'</p>')+'</article>'
}
// Previous and next follow the list the reader came from: the open person's records, or the filtered Records page.
function viewRecord(id){
  const person=stack.findLast(v=>v.type==='person')
  const from=person?people[person.id].refs.map(regRecord).filter(Boolean):page==='Records'?regResults():[]
  let list=from.filter(r=>regHasImage(r)&&viewable(regSource(r)))
  if(!list.some(r=>r.id===id))list=[regRecord(id)]
  return viewImages(list.map(r=>({url:regSource(r),title:r.title,note:r.year})),list.findIndex(r=>r.id===id))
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
  }else if(a==='rGroup'){
    register.group=b
    recordsPage()
    $('regGroup'+b)?.focus({preventScroll:true})
  }else if(a==='rClear'){
    register=regFilters()
    recordsPage()
    $('regQ').focus({preventScroll:true})
  }else if(a==='rCSV')regCSV()
  else return false
  return true
}
