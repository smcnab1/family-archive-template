// Read-only projections over the research edition and the owner's additions.
// Keep user text as escaped text, including search values, titles and private notes.
const regFilters=()=>({q:'',group:'',type:'',grade:'',pics:false,order:'featured'})
let register=regFilters(), researchSection='Questions', researchPlace='', researchLine='All'
const regNorm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const regJoin=(...items)=>items.filter(Boolean).map(v=>esc(String(v))).join(' · ')
const regSelect=(id,label,opts,value)=>'<select id="'+id+'" aria-label="'+label+'">'+opts.map(([k,n])=>'<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select>'
const regMemo=id=>state.memo?.[id]||{}
const regRecord=id=>derive('records',()=>new Map(shownRecords().map(r=>[r.id,r]))).get(id)
const regHasImage=r=>!!((r.pic&&D.pictures?.[r.pic])||(r.scan&&!r.pdf))
const regSource=r=>r.pic&&D.pictures?.[r.pic]?archiveFile(D.pictures[r.pic]):safeMedia(r.scan)
// Lists people in archive order, whichever side holds the link.
const regPeople=r=>derive('linked',()=>{
  const linked=new Map()
  const link=(record,id)=>{if(!linked.has(record))linked.set(record,new Set());linked.get(record).add(id)}
  for(const id of Object.keys(people))for(const ref of people[id].refs||[])link(ref,id)
  for(const record of records)for(const id of record.persons||[])if(people[id])link(record.id,id)
  const order=new Map(Object.keys(people).map((id,i)=>[id,i]))
  return new Map([...linked].map(([k,ids])=>[k,[...ids].sort((a,b)=>order.get(a)-order.get(b))]))
}).get(r.id)||[]
const regFiles=id=>(D.manifest||[]).filter(m=>m&&m.id===id&&typeof m.file==='string'&&archiveFile(m.file))
const regHasPDF=r=>!!(r.pdf&&r.scan)||regFiles(r.id).some(m=>/\.pdf$/i.test(m.file))
const regCollections=()=>[['','All records'],['images','Photos & media'],['documents','Sources & documents'],['saved','Saved for review'],['personal','My additions'],['leads','Conflicts & gaps']].filter(([k])=>!readOnly()||!['saved','personal'].includes(k))
// A record can name its own type. Otherwise the title decides, then the source.
const recordTypes=[[/photo|portrait|snapshot|postcard/i,'Photographs'],[/birth|bapti|christen/i,'Births and baptisms'],[/marriage|banns|wedding/i,'Marriages'],
  [/death|burial|grave|cemeter|memorial|obituar|probate/i,'Deaths and burials'],[/census|register|director(y|ies)|electoral/i,'Registers and censuses'],
  [/newspaper|gazette|chronicle/i,'Newspapers'],[/letter|notebook|diary|journal/i,'Letters and notebooks'],[/\bmaps?\b/i,'Maps']]
const recordType=r=>typeof r.type==='string'&&r.type.trim()||[r.title,r.source].map(v=>recordTypes.find(([words])=>words.test(v||''))?.[1]).find(Boolean)||'Other records'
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
  const {group,type,grade,pics,q,order}=register, query=regNorm(q).trim(), terms=query.split(/\s+/)
  const matchID=shownRecords().some(r=>regNorm(r.id)===query)
  const list=shownRecords().filter(r=>{
    if(grade&&grade!==r.grade||type&&type!==recordType(r)||pics&&!regHasImage(r))return false
    if(group==='images'&&!regHasImage(r)||group==='documents'&&regHasImage(r)&&!regHasPDF(r)&&!D.transcriptions?.[r.id]||group==='saved'&&!regMemo(r.id).flag||group==='personal'&&!r.personal)return false
    if(group==='leads'&&!['Access limit','Conflict','Search log','Unlinked'].includes(r.grade))return false
    if(!query)return true
    if(matchID)return regNorm(r.id)===query
    const content=regNorm([r.id,r.year,r.title,r.grade,r.source,r.url,r.ref,r.detail,r.check,r.next,r.confidence,D.transcriptions?.[r.id]?.flat().join(" "),r.review,regMemo(r.id).text,...regPeople(r).map(id=>people[id].name)].join(' '))
    return terms.every(t=>content.includes(t))
  })
  const rank=r=>r.personal?-1:regHasImage(r)?0:1
  return list.sort((a,b)=>order==='id'?a.id.localeCompare(b.id,'en',{numeric:true}):order==='year'?(Number(a.year)||9999)-(Number(b.year)||9999):order==='latest'?(Number(b.year)||0)-(Number(a.year)||0):rank(a)-rank(b))
}
// Photos & media is a picture wall: the picture opens the viewer and the caption opens the record.
function regTile(r){
  const image=regImage(r),year=esc(r.year||'Undated'),credit=creditText(r)
  if(register.group==='images'&&image)return '<li class="picture">'+btn('view:'+r.id,image,'frame','Enlarge image: '+r.title)+btn('doc:'+r.id,'<strong>'+esc(r.title)+'</strong><small>'+year+'</small>'+(credit?'<small>Credit: '+esc(credit)+'</small>':''),'caption')+'</li>'
  const from=r.source||r.ref,who=regPeople(r)
  return '<li>'+btn('doc:'+r.id,'<span class="face"><span class="year">'+year+'</span><strong>'+esc(r.title)+'</strong>'+(from?'<small>'+esc(from)+'</small>':'')+
    (who.length?'<small>'+esc(people[who[0]].name)+(who.length>1?' and '+(who.length-1)+' more':'')+'</small>':'')+
    '<span class="facts">'+(r.grade?'<span class="tag">'+esc(r.grade)+'</span>':'')+(regHasPDF(r)?'<span class="tag">'+icon('file')+'PDF</span>':'')+(D.transcriptions?.[r.id]?'<span class="tag">Transcribed</span>':'')+(regMemo(r.id).flag?'<span class="tag">'+icon('check')+'Saved</span>':'')+'</span></span>'+image,'tile')+'</li>'
}
function regRender(){
  const list=regResults()
  $('regCount').textContent=list.length+' of '+shownRecords().length+' records'
  $('regMatches').className=register.group==='images'?'pictures':'cards'
  $('regMatches').innerHTML=list.length?list.slice(0,limits.records).map(regTile).join(''):'<li class="empty">No records match. Try another name or clear the filters.</li>'
  $('regMore').innerHTML=moreButton('records',list.length)
  $('regClear').hidden=!(register.grade||register.type||register.pics||register.group||register.q||register.order!=='featured')
}
function recordsPage(){
  limits.records=pageSize
  const pick=(label,values)=>[['',label],...[...new Set(values.filter(Boolean))].sort().map(x=>[x,x])]
  const order=[['featured','Featured first'],['year','Earliest first'],['latest','Latest first'],['id','Record ID']]
  $('main').innerHTML='<section class="wrap records"><div class="actions"><h1>Records</h1>'+(readOnly()?'':btn('newRecord',icon('plus')+'Add record','primary'))+'</div>'+
    '<div class="collections" role="group" aria-label="Collection">'+regCollections().map(([k,n])=>'<button type="button" id="regGroup'+k+'" aria-pressed="'+(k===register.group)+'" data-act="rGroup:'+k+'">'+esc(n)+'</button>').join('')+'</div>'+
    '<div class="filters"><input type="search" autocomplete="off" placeholder="Name, place or reference" aria-label="Search records and notes" id="regQ" value="'+esc(register.q)+'">'+
    regSelect('regType','Type of record',pick('Any type',shownRecords().map(recordType)),register.type)+regSelect('regGrade','Evidence assessment',pick('Any assessment',shownRecords().map(r=>r.grade)),register.grade)+regSelect('regOrder','Order',order,register.order)+
    (register.group==='images'?'':'<label class="toggle"><input type="checkbox" id="regPics"'+(register.pics?' checked':'')+'>With images</label>')+'</div>'+
    '<div class="results"><small role="status" id="regCount"></small><div class="row"><span id="regClear">'+btn('rClear','Clear filters')+'</span>'+btn('rCSV',icon('save')+'CSV','border',readOnly()?'Export filtered records as CSV':'Export filtered records with private notes as CSV')+'</div></div><ul id="regMatches"></ul><div id="regMore"></div></section>'
  const update=()=>{limits.records=pageSize;regRender()}
  $('regQ').oninput=e=>{register.q=e.target.value;update()}
  for(const key of ['Type','Grade','Order'])$('reg'+key).onchange=e=>{register[key.toLowerCase()]=e.target.value;update()}
  if($('regPics'))$('regPics').onchange=e=>{register.pics=e.target.checked;update()}
  regRender()
}
function regCSV(){
  const list=regResults()
  if(!list.length)return tell('No matching records to export.')
  const quote=v=>'"'+String(v??'').replace(/^(?=\s*[=+@\-]|[\t\r\n])/,"'").replaceAll('"','""')+'"'
  const rows=[['ID','Year','Title','Status','Reference','Repository','Source URL','Evidence and limits','Reviewed','Image in tree','Related IDs','Saved','Private notes'],...list.map(r=>[r.id,r.year,r.title,r.grade,r.ref,r.source,r.url,[r.check,r.detail,r.confidence,r.next].filter(Boolean).join(' '),r.review,regHasImage(r)?'Yes':'',String(D.related[r.id]||'').split(' ').filter(openRecord).join(' '),regMemo(r.id).flag?'Yes':'',regMemo(r.id).text])]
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
  if(!r)return '<p>'+(!openRecord(id)?'This record is linked to a living person or names one, and living people’s details are hidden. Change this in Archive settings.':'Record unavailable.')+'</p>'
  const memo=regMemo(id), peopleHere=regPeople(r), related=(D.related[id]||'').split(' ').filter(k=>regRecord(k))
  const image=regImage(r)
  const attachment=r.pdf&&r.scan&&safeMedia(r.scan)
  const file=(link,name,label)=>'<a class="file" '+link+'>'+icon('file')+'<span class="flex">'+esc(name)+'<small>'+label+'</small></span></a>'
  const files=(attachment?file('download="archive-record-'+esc(id)+'.pdf" href="'+esc(attachment)+'"','Attached document','Download PDF'):'')+
    regFiles(id).map(m=>file('href="'+esc(archiveFile(m.file))+'" target="_blank" rel="noopener noreferrer"',String(m.original||m.file).split('/').pop(),'Open in a new tab')).join('')
  const facts=[['Date',r.year||'Undated'],['Source',r.source||'Private addition'],['Photo credit',r.credit],['Licence',r.licence||r.license||r.rights],['Reference',r.ref],['Assessment',r.grade],['Reviewed',r.review],['Record ID',id]].filter(([,v])=>v)
  return '<article class="record"><div class="actions"><span class="year">'+esc(r.year||'Undated')+'</span>'+(r.personal&&!readOnly()?btn('editRecord:'+id,icon('edit')+'Edit','border'):'')+'</div><h2>'+esc(r.title)+'</h2>'+
    (image?btn('view:'+id,image+'<span class="enlarge">'+icon('zoom')+'Enlarge image</span>','plate','Enlarge image: '+r.title):'')+
    (r.detail?foldText(r.detail):'')+(findStory('record-'+encodeURIComponent(id))?btn('story:record-'+encodeURIComponent(id),icon('stories')+'Open in Stories','border'):'')+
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
  if(!regRecord(id))return tell('This record is unavailable.')
  const person=stack.findLast(v=>v.type==='person')
  const from=person?people[person.id].refs.map(regRecord).filter(Boolean):page==='Records'?regResults():page==='Stories'?findStory(openStory)?.records||[]:[]
  let list=from.filter(r=>regHasImage(r)&&viewable(regSource(r)))
  if(!list.some(r=>r.id===id))list=[regRecord(id)]
  return viewImages(list.map(r=>({url:regSource(r),title:r.title,note:[r.year,creditText(r)&&'Credit: '+creditText(r)].filter(Boolean).join(', ')})),list.findIndex(r=>r.id===id))
}
function researchBodies(){
  const rows=s=>(s||'').split(' ').filter(Boolean).map(recordRow).join('')
  if(researchSection==='Branches'){
    return shownBranches().map(({name,why,codes,i})=>regDetails(name,'<p>'+esc(why)+'</p>'+rows(codes)+regDetails('People ('+branchPeople(i).length+')',branchPeople(i).map(id=>personRow(id)).join('')))).join('')||
      '<p>'+orHidden('Use the tree and linked records to review family branches.')+'</p>'
  }
  if(researchSection==='Timeline'){
    const events=[]
    for(const id of Object.keys(people)){
      const p=shown(id)
      if(researchLine==='Family'&&p.grade!=='Family')continue
      for(const [date,label] of [[p.born,'Birth'],[p.died,'Death']])if(date)events.push([date,p.name,label,'person:'+id])
    }
    for(const r of shownRecords()){
      if(!r.year||researchLine==='Family'&&!['Family','Family account'].includes(r.grade))continue
      events.push([String(r.year),r.title,regJoin(r.id,r.grade),'doc:'+r.id])
    }
    const year=row=>Number(String(row[0]).match(/\d{4}/)?.[0]||9999)
    events.sort((a,b)=>year(a)-year(b))
    const decades=new Map()
    for(const row of events){const y=year(row),name=y===9999?'Undated':Math.floor(y/10)*10+'s';decades.set(name,[...(decades.get(name)||[]),row])}
    return regSelect('researchFilter','Timeline scope',[['All','All dated entries'],['Family','Family accounts & events']],researchLine)+'<p class="note">Record dates may refer to publication or registration. Dates from proposed branches remain provisional.</p>'+
      [...decades].map(([name,rows])=>regDetails(name+' ('+rows.length+')',rows.map(([date,title,label,action])=>btn(action,'<span class="year">'+esc(date)+'</span><span class="flex">'+esc(title)+'<small>'+label+'</small></span>'+icon('next'),'entry')).join(''),events.length<40)).join('')
  }
  if(researchSection==='Places'){
    const places=placeNames()
    if(!places.length)return '<p>'+orHidden('No places are recorded yet.')+'</p>'
    if(!places.includes(researchPlace))researchPlace=places[0]
    const ids=Object.keys(people).filter(id=>locations(people[id]).includes(researchPlace))
    const linked=rows(Object.hasOwn(D.townRefs,researchPlace)?D.townRefs[researchPlace]:'')
    return regSelect('researchFilter','Location',places.map(x=>[x,x]),researchPlace)+
      '<p class="note">'+esc((Object.hasOwn(D.placeNotes,researchPlace)&&D.placeNotes[researchPlace])||'Places include research leads. A profile connection does not establish a birthplace.')+'</p>'+
      (ids.length?'<h3>People</h3>'+ids.map(id=>personRow(id)).join(''):'')+(linked?'<h3>Selected evidence</h3>'+linked:'')
  }
  return shownLog().map(([name,body])=>regDetails(name,'<p>'+esc(body)+'</p>')).join('')||
    '<p>'+orHidden('No research log entries.')+'</p>'
}
function regResearchBody(){
  if(researchSection==='Questions')return triageBody()
  $('regBody').innerHTML=researchBodies()
  if($('researchFilter'))$('researchFilter').onchange=e=>{
    if(researchSection==='Timeline')researchLine=e.target.value
    else researchPlace=e.target.value
    regResearchBody()
    $('researchFilter').focus({preventScroll:true})
  }
}
function researchPage(){
  const sections=[['Questions','Open questions'],['Branches','Branches'],['Timeline','Timeline'],['Places','Places'],['Log','Log']]
  $('main').innerHTML='<section class="wrap research"><h1>Research</h1><div class="collections" role="group" aria-label="Research sections">'+sections.map(([k,n])=>'<button type="button" id="regTab'+k+'" aria-pressed="'+(researchSection===k)+'" data-act="rSection:'+k+'">'+n+'</button>').join('')+'</div><div id="regBody"></div></section>'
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
  }else if(a==='rIssue'){
    triageFilter.kind=triageFilter.kind===b?'':b
    limits.triage=40
    triageResults()
    $('issue'+b)?.focus({preventScroll:true})
  }else if(a==='rAllIssues'){
    triageFilter=triageFilters()
    triageBody()
    $('tQ').focus({preventScroll:true})
  }else if(a==='rCSV')regCSV()
  else return false
  return true
}
